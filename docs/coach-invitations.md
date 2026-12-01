# Coach ↔ athlete invitations

How a coach on the [Coaching Dashboard](https://github.com/CSU-Northridge-ARCS-Dev/coaching-dashboard)
gets access to an athlete's data in this app, and what each step writes to Firestore.

## Lifecycle

| Step | Who | Firestore writes |
| --- | --- | --- |
| 1. Invite | Dashboard, `sendInvitation.js` | `Invitations/{id}` = `{ coachId, coachFirstName, coachLastName, coachEmail, athleteEmail, athleteId, status: "pending", createdAt }`<br>`Users/{coachId}.invitationsSent` += invitation ref<br>`Users/{athleteId}.pendingPermissions` += coach ref |
| 2. Notify | Cloud Function `sendInvitationNotification` (`SmartClothingApp/functions`) | none — sends an Expo push to `Users/{athleteId}.expoPushToken` if one is stored |
| 3. Prompt | App, `startPendingPermissionsListener` | none — a real-time listener on `Users/{uid}` opens the **Permissions Request** popup |
| 4. Accept | App, `startAcceptCoachInvitation` (one batch) | `Users/{athleteId}.coachList` += coach ref<br>`Users/{athleteId}.pendingPermissions` −= coach ref<br>`Users/{coachId}.authorizedAthletes` += athlete ref<br>`Invitations/{id}.status` = `"accepted"`, plus `athleteId`, `respondedAt` |

## Managing approved coaches

In **Settings → Manage Permissions → Approved Coaches**, swipe a coach's row to the left. **Stop**, **Share** and
**Delete** only change the screen: Stop/Share recolors the row, and Delete hides it. Nothing is written until
**Save Changes**, which applies the changes in order: pending-coach accepts, then Stop/Share, then Delete. Each
one is a single batch. **Cancel**, or closing the screen, discards the staged changes, and toggling a coach
twice before saving writes nothing.

| Action | Who | Firestore writes | Effect on the dashboard |
| --- | --- | --- | --- |
| **Stop** | `startSetCoachSharing(coach, false)` | `Users/{athleteId}.disabledCoachList` += coach ref<br>`Users/{coachId}.authorizedAthletes` −= athlete ref | The athlete disappears for that coach. The coach stays in `coachList`, so sharing can resume |
| **Share** | `startSetCoachSharing(coach, true)` | `Users/{athleteId}.disabledCoachList` −= coach ref<br>`Users/{coachId}.authorizedAthletes` += athlete ref | The athlete is visible to the coach again |
| **Delete** | `deleteFromCoachAccess(coach)` | `Users/{athleteId}.coachList`, `disabledCoachList`, `pendingPermissions` −= coach ref<br>`Users/{coachId}.authorizedAthletes` −= athlete ref<br>this athlete's `"accepted"` invites from the coach: `status` = `"revoked"`, `revokedAt` | The athlete disappears; the coach can send a new invite |

The dashboard only checks `authorizedAthletes`, so that field is what actually grants or removes access.
A paused coach shows with the error color in the list, and the row's button reads **Share**.

Invitation `status` values: `pending` → `accepted` → `revoked`.

## Coach side: dashboard Athlete Access page

| Button | Firestore writes (one batch) |
| --- | --- |
| **×** on a pending athlete | deletes the `Invitations` doc(s); coach `invitationsSent` −= invite; athlete `pendingPermissions` −= coach. The popup in the app closes by itself |
| **Revoke** on an authorized athlete | the same writes as **Delete** in the app (above) |

Code: `coaching-dashboard/src/features/athlete-access/api/athleteAccess.js`.

The dashboard lists a coach's athletes from `Users/{coachId}.authorizedAthletes`
(`GET /api/getUsers?coachId=…`) and its **Pending Invitations** list from
`Invitations` where `status == "pending"`.

Steps 1 and 4 both work without push notifications. The popup in step 3 comes
from Firestore, so it shows up on an emulator even when no push is delivered.

## When the popup appears

- **On app start**, if `pendingPermissions` holds any coach not already in `coachList`.
- **While the app is open**, as soon as a new invitation arrives.
- **After tapping a push notification**, but only if the invitation is still pending.

It never opens with an empty list, and it closes by itself once nothing is pending
(for example, after accepting from **Settings → Manage Permissions**).
**Cancel** leaves the invitation pending, and the popup shows again on the next app start.

## Code map

| Concern | File |
| --- | --- |
| Resolve / listen / accept | `src/actions/userActions.js`: `resolvePendingCoaches`, `fetchPendingPermissions`, `startPendingPermissionsListener`, `startAcceptCoachInvitation` |
| Listener start/stop on sign-in/out, notification taps | `App.js` |
| Startup popup | `src/components/NotificationPermissionsModal/index.jsx` |
| Settings screen (pending + approved coaches) | `src/components/PermissionsModal/index.jsx`, `CoachAccessSwipeAction.jsx` |
| Stop / Share / Delete | `src/actions/userActions.js`: `startSetCoachSharing`, `deleteFromCoachAccess`, `fetchCoachAccess` |

## Fixed in this change

| Symptom | Cause | Fix |
| --- | --- | --- |
| No popup after the coach sends an invite | Pending invites were only checked once, when auth state changed, so an invite sent while the app was open was missed | Real-time `onSnapshot` listener on `Users/{uid}` |
| Blank popup on the next launch | Popup visibility wasn't tied to the pending list: a notification response or a stale check opened it with nothing to show. `getLastNotificationResponseAsync()` wasn't awaited, so that path threw on startup | The popup renders only when the resolved list is non-empty, already-approved coaches are filtered out, and the notification path re-reads Firestore and awaits the call |
| Invitation stays `"pending"`; dashboard never shows the athlete | Nothing ever updated `Invitations`. The accept writes were fired one after another without being awaited, and the coach-side write used Redux `uuid`, which can be `null`. The modal closed before the writes finished | `startAcceptCoachInvitation` writes all four updates in one awaited `writeBatch` using `auth.currentUser`, and the modal closes only after it succeeds |
| **Stop** didn't save anything | The button only toggled a color in the app; the code that saved it was commented out | Staged on screen; **Save Changes** calls `startSetCoachSharing`, which updates `disabledCoachList` and the coach's `authorizedAthletes` |
| **Delete** left the coach with access | It only removed the coach from the athlete's `coachList`; the coach's `authorizedAthletes`, which the dashboard reads, was never touched. Errors were ignored | Staged on screen; **Save Changes** calls `deleteFromCoachAccess`, which updates both sides and revokes the invite in one awaited batch. Failures show an error |
| Paused coaches looked active after reopening Settings | Signup writes `disabledCoachList`, but it was read back as `CoachListDisabled`, and the screen marked every coach as sharing | Read `disabledCoachList`, and start each row from `sharingEnabled` |
| Dashboard form never reset after a successful invite | `sendInvitation` returned `"Inviation sent successfully."` (typo) but the form checked for `"Invitation…"` | Shared `INVITATION_SENT` constant (dashboard repo) |

## Testing it end to end

1. Sign up as the athlete in the app. Sign up as the coach at `http://localhost:5173/register` with a different email.
2. With the app open on the athlete account, send an invite from the dashboard's `/invitation` page.
   The popup should appear within a second or two, and the dashboard should list the invite under **Pending Invitations**.
3. Switch the coach on and tap **Save Changes**. In Firestore, check that:
   - `Invitations/{id}.status` is `"accepted"`,
   - the coach's `authorizedAthletes` contains the athlete,
   - the athlete's `coachList` contains the coach and `pendingPermissions` is empty.
4. Close and reopen the app. No popup should appear. Reload the dashboard: the invite is gone from **Pending Invitations**,
   and the athlete appears for that coach.

## Known gaps

- **No decline.** Cancel only postpones, so `status: "declined"` is never written.
- **"More" button.** The third swipe action on an approved coach still does nothing.
- **Dashboard invitation email.** `email-service/` (MailHog/nodemailer) isn't called from the dashboard yet.
- **Cloud Function runtime.** `functions/package.json` targets Node 18, which Cloud Functions no longer supports.
  Push delivery needs the function redeployed on a supported runtime.
- **Invitations accepted before this fix.** They stay `"pending"`, and the dashboard won't let you re-invite
  ("Coach is already tracking the athlete"). Fix each one in the Firebase console: set `Invitations/{id}.status`
  to `"accepted"`, and add a reference to `Users/{athleteId}` in the coach's `authorizedAthletes` array if it's missing.
