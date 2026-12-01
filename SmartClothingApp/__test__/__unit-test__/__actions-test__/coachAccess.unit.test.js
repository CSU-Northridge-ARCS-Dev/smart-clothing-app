/**
 * Coach access removal (coaching-dashboard issue #43).
 *
 * Covers the athlete's "Delete" on an approved coach (deleteFromCoachAccess),
 * including connections created by accepting an invitation, which both the
 * notification popup and Settings → Manage Permissions do through
 * startAcceptCoachInvitation.
 *
 * Firestore is replaced by a small in-memory store so the tests can check the
 * resulting documents, not just which functions were called. Like a real
 * Firestore batch, a commit applies every update or none.
 *
 * @file coachAccess.unit.test.js
 */
import { auth } from "../../../firebaseConfig.js";
import {
  deleteFromCoachAccess,
  startAcceptCoachInvitation,
  startSetCoachSharing,
} from "../../../src/actions/userActions.js";
import { REMOVE_FROM_COACH_ACCESS } from "../../../src/actions/types.js";

const mockDb = { docs: new Map(), commits: [], failCommit: false };

jest.mock("firebase/firestore", () => {
  const ref = (path) => ({ path, id: path.split("/").pop() });
  const snap = (path) => ({
    id: path.split("/").pop(),
    ref: ref(path),
    exists: () => mockDb.docs.has(path),
    data: () => mockDb.docs.get(path),
  });
  const apply = (current, update) => {
    const next = { ...current };
    for (const [key, value] of Object.entries(update)) {
      if (value && value.op === "arrayUnion") {
        const list = [...(next[key] || [])];
        value.items.forEach((item) => {
          if (!list.some((old) => old.path === item.path)) list.push(item);
        });
        next[key] = list;
      } else if (value && value.op === "arrayRemove") {
        next[key] = (next[key] || []).filter(
          (old) => !value.items.some((item) => item.path === old.path)
        );
      } else {
        next[key] = value;
      }
    }
    return next;
  };
  return {
    doc: (_db, collectionName, id) => ref(`${collectionName}/${id}`),
    collection: (_db, name) => ({ name }),
    where: (field, op, value) => ({ field, op, value }),
    query: (coll, ...filters) => ({ coll, filters }),
    getDoc: async (r) => snap(r.path),
    getDocs: async (q) => {
      const docs = [...mockDb.docs.keys()]
        .filter((path) => path.startsWith(`${q.coll.name}/`))
        .filter((path) => q.filters.every((f) => mockDb.docs.get(path)[f.field] === f.value))
        .map(snap);
      return { docs, empty: docs.length === 0, forEach: (fn) => docs.forEach(fn) };
    },
    writeBatch: () => {
      const ops = [];
      return {
        update: (r, data) => ops.push({ path: r.path, data }),
        commit: async () => {
          if (mockDb.failCommit) throw new Error("commit failed");
          // Real batches fail as a whole if any document is missing.
          ops.forEach(({ path }) => {
            if (!mockDb.docs.has(path)) throw new Error(`No document to update: ${path}`);
          });
          ops.forEach(({ path, data }) => mockDb.docs.set(path, apply(mockDb.docs.get(path), data)));
          mockDb.commits.push(ops);
        },
      };
    },
    arrayUnion: (...items) => ({ op: "arrayUnion", items }),
    arrayRemove: (...items) => ({ op: "arrayRemove", items }),
    serverTimestamp: () => "SERVER_TIMESTAMP",
  };
});

jest.mock("../../../firebaseConfig.js", () => ({ auth: { currentUser: null }, database: {} }));
jest.mock("firebase/auth", () => ({}));
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));
jest.mock("../../../src/utils/localStorage.js", () => ({}));
jest.mock("../../../src/utils/notifications", () => ({
  registerForPushNotificationsAsync: jest.fn(),
}));

const u = (id) => ({ path: `Users/${id}`, id });
const paths = (list = []) => list.map((r) => r.path);
const user = (id) => mockDb.docs.get(`Users/${id}`);
const invite = (id) => mockDb.docs.get(`Invitations/${id}`);
const snapshot = () => JSON.stringify([...mockDb.docs.entries()]);
const signIn = (uid, email = `${uid}@example.test`) => {
  auth.currentUser = { uid, email };
};
const run = (thunk, state = { user: { pendingPermissions: [] } }) => {
  const dispatch = jest.fn();
  return { dispatch, done: thunk(dispatch, () => state) };
};

// "athlete" has approved "coach" and "otherCoach"; "coach" also coaches "athlete2".
beforeEach(() => {
  mockDb.docs = new Map([
    ["Users/coach", { role: "coach", authorizedAthletes: [u("athlete"), u("athlete2")] }],
    ["Users/otherCoach", { role: "coach", authorizedAthletes: [u("athlete")] }],
    ["Users/athlete", { coachList: [u("coach"), u("otherCoach")], disabledCoachList: [], pendingPermissions: [] }],
    ["Users/athlete2", { coachList: [u("coach")], disabledCoachList: [], pendingPermissions: [] }],
    ["Invitations/accepted", { coachId: "coach", athleteEmail: "athlete@example.test", status: "accepted" }],
    ["Invitations/athlete2", { coachId: "coach", athleteId: "athlete2", athleteEmail: "athlete2@example.test", status: "accepted" }],
    ["Invitations/fromOtherCoach", { coachId: "otherCoach", athleteId: "athlete", status: "accepted" }],
  ]);
  mockDb.commits = [];
  mockDb.failCommit = false;
  signIn("athlete");
  jest.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

describe("deleteFromCoachAccess (athlete deletes an approved coach)", () => {
  test("removes the link from both accounts in one save and revokes the invitation", async () => {
    const { dispatch, done } = run(deleteFromCoachAccess({ coachId: "coach" }));
    await done;
    expect(paths(user("athlete").coachList)).toEqual(["Users/otherCoach"]);
    expect(paths(user("coach").authorizedAthletes)).toEqual(["Users/athlete2"]);
    expect(invite("accepted")).toMatchObject({ status: "revoked", revokedAt: "SERVER_TIMESTAMP" });
    expect(mockDb.commits).toHaveLength(1);
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: REMOVE_FROM_COACH_ACCESS, payload: { coachId: "coach" } })
    );
  });

  test("leaves every other coach–athlete connection unchanged", async () => {
    await run(deleteFromCoachAccess({ coachId: "coach" })).done;
    expect(paths(user("otherCoach").authorizedAthletes)).toEqual(["Users/athlete"]);
    expect(paths(user("athlete2").coachList)).toEqual(["Users/coach"]);
    expect(invite("athlete2").status).toBe("accepted");
    expect(invite("fromOtherCoach").status).toBe("accepted");
  });

  test("also removes a paused coach and any leftover pending request", async () => {
    Object.assign(user("athlete"), { disabledCoachList: [u("coach")], pendingPermissions: [u("coach")] });
    user("coach").authorizedAthletes = [u("athlete2")]; // Stop already removed the athlete
    await run(deleteFromCoachAccess({ coachId: "coach" })).done;
    expect(user("athlete").disabledCoachList).toEqual([]);
    expect(user("athlete").pendingPermissions).toEqual([]);
    expect(paths(user("athlete").coachList)).toEqual(["Users/otherCoach"]);
  });

  test("a connection accepted from an invitation (popup or Settings) can be removed", async () => {
    mockDb.docs.set("Users/newCoach", { role: "coach", authorizedAthletes: [] });
    mockDb.docs.set("Invitations/pending", { coachId: "newCoach", athleteEmail: "Athlete@Example.test", status: "pending" });
    user("athlete").pendingPermissions = [u("newCoach")];
    const coach = { coachId: "newCoach", ref: u("newCoach") };
    const state = { user: { pendingPermissions: [coach] } };

    await run(startAcceptCoachInvitation(coach), state).done;
    expect(paths(user("athlete").coachList)).toContain("Users/newCoach");
    expect(paths(user("newCoach").authorizedAthletes)).toEqual(["Users/athlete"]);
    expect(invite("pending")).toMatchObject({ status: "accepted", athleteId: "athlete" });

    await run(deleteFromCoachAccess(coach)).done;
    expect(paths(user("athlete").coachList)).not.toContain("Users/newCoach");
    expect(user("newCoach").authorizedAthletes).toEqual([]);
    expect(invite("pending").status).toBe("revoked");
  });

  test("a failed save changes nothing and keeps the coach in the app", async () => {
    const before = snapshot();
    mockDb.failCommit = true;
    const { dispatch, done } = run(deleteFromCoachAccess({ coachId: "coach" }));
    await expect(done).rejects.toThrow("commit failed");
    expect(snapshot()).toBe(before);
    expect(dispatch).not.toHaveBeenCalled();
  });

  test("repeating a removal causes no error and does not restore access", async () => {
    await run(deleteFromCoachAccess({ coachId: "coach" })).done;
    await expect(run(deleteFromCoachAccess({ coachId: "coach" })).done).resolves.toBeUndefined();
    expect(paths(user("athlete").coachList)).toEqual(["Users/otherCoach"]);
    expect(paths(user("coach").authorizedAthletes)).toEqual(["Users/athlete2"]);
    const restoring = mockDb.commits.flat().filter(({ data }) =>
      Object.values(data).some((value) => value && value.op === "arrayUnion"));
    expect(restoring).toEqual([]);
  });

  test("still works when the coach's account no longer exists", async () => {
    mockDb.docs.delete("Users/coach");
    await run(deleteFromCoachAccess({ coachId: "coach" })).done;
    expect(paths(user("athlete").coachList)).toEqual(["Users/otherCoach"]);
  });

  test("requires a signed-in athlete and writes nothing otherwise", async () => {
    auth.currentUser = null;
    await expect(run(deleteFromCoachAccess({ coachId: "coach" })).done).rejects.toThrow("No signed-in user");
    expect(mockDb.commits).toEqual([]);
  });

  test("an athlete who is not linked cannot remove another athlete's connection", async () => {
    mockDb.docs.set("Users/stranger", { coachList: [], disabledCoachList: [], pendingPermissions: [] });
    signIn("stranger");
    await run(deleteFromCoachAccess({ coachId: "coach" })).done;
    expect(paths(user("coach").authorizedAthletes)).toEqual(["Users/athlete", "Users/athlete2"]);
    expect(paths(user("athlete").coachList)).toEqual(["Users/coach", "Users/otherCoach"]);
    expect(invite("accepted").status).toBe("accepted");
    const touched = [...new Set(mockDb.commits.flat().map(({ path }) => path))];
    expect(touched.sort()).toEqual(["Users/coach", "Users/stranger"]);
  });
});

// smart-clothing-app#115: a coach ended up tracking the wrong account after
// someone switched accounts on the same phone. The old code linked whatever
// user ID was saved in app state, which could still be the previous account.
// Every write must use the account actually signed in to Firebase.
describe("account switching on one phone (smart-clothing-app #115)", () => {
  const STALE_STATE = { user: { uuid: "oldAccount", pendingPermissions: [], coachAccess: [] } };
  const coach = { coachId: "newCoach", ref: u("newCoach") };

  beforeEach(() => {
    mockDb.docs.set("Users/oldAccount", { coachList: [], disabledCoachList: [], pendingPermissions: [] });
    mockDb.docs.set("Users/newCoach", { role: "coach", authorizedAthletes: [] });
    mockDb.docs.set("Users/newAccount", { coachList: [], disabledCoachList: [], pendingPermissions: [u("newCoach")] });
    mockDb.docs.set("Invitations/forNewAccount", { coachId: "newCoach", athleteEmail: "new@example.test", status: "pending" });
    signIn("newAccount", "new@example.test");
  });

  test("accepting links the signed-in account, not a previous account still saved in the app", async () => {
    await run(startAcceptCoachInvitation(coach), { user: { ...STALE_STATE.user, pendingPermissions: [coach] } }).done;
    expect(paths(user("newCoach").authorizedAthletes)).toEqual(["Users/newAccount"]);
    expect(paths(user("newAccount").coachList)).toEqual(["Users/newCoach"]);
    expect(user("newAccount").pendingPermissions).toEqual([]);
    expect(invite("forNewAccount")).toMatchObject({ status: "accepted", athleteId: "newAccount" });
    expect(user("oldAccount").coachList).toEqual([]);
  });

  test("an invitation for a different account on the same phone is not accepted", async () => {
    mockDb.docs.set("Invitations/forOldAccount", { coachId: "newCoach", athleteId: "oldAccount", athleteEmail: "old@example.test", status: "pending" });
    await run(startAcceptCoachInvitation(coach), { user: { ...STALE_STATE.user, pendingPermissions: [coach] } }).done;
    expect(invite("forOldAccount").status).toBe("pending");
    expect(paths(user("newCoach").authorizedAthletes)).not.toContain("Users/oldAccount");
  });

  test("Stop and Delete also act on the signed-in account only", async () => {
    Object.assign(user("newCoach"), { authorizedAthletes: [u("newAccount"), u("oldAccount")] });
    Object.assign(user("newAccount"), { coachList: [u("newCoach")], pendingPermissions: [] });
    Object.assign(user("oldAccount"), { coachList: [u("newCoach")] });
    await run(startSetCoachSharing(coach, false), STALE_STATE).done;
    expect(paths(user("newAccount").disabledCoachList)).toEqual(["Users/newCoach"]);
    expect(user("oldAccount").disabledCoachList).toEqual([]);
    await run(deleteFromCoachAccess(coach), STALE_STATE).done;
    expect(paths(user("newCoach").authorizedAthletes)).toEqual(["Users/oldAccount"]);
    expect(paths(user("oldAccount").coachList)).toEqual(["Users/newCoach"]);
  });
});
