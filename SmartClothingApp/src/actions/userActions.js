import {
  collection,
  addDoc,
  setDoc,
  doc,
  updateDoc,
  getDoc,
  getDocs,
  where,
  query,
  getFirestore,
  deleteDoc,
  orderBy,
  arrayUnion,
  arrayRemove,
  onSnapshot,
  writeBatch,
  serverTimestamp,
} from "firebase/firestore";

import { 
  storeUID, 
  storeMetrics, 
  storeFirstName, 
  storeLastName, 
  storeEmail, 
  getUID, 
  getMetrics, 
  getFirstName, 
  getLastName, 
  getEmail, 
  clearUID, 
  clearMetrics, 
  clearFirstName, 
  clearLastName, 
  clearEmail ,
  storeToken,
  clearToken
} from "../utils/localStorage.js";

import { auth, database } from "../../firebaseConfig.js";
import { firebaseErrorsMessages } from "../utils/firebaseErrorsMessages.js";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  updateEmail,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from "firebase/auth";

import {
  LOGIN_WITH_EMAIL,
  SIGNUP_WITH_EMAIL,
  LOGOUT,
  UPDATE_PROFILE,
  UPDATE_USER_METRICS_DATA,
  UPDATE_EMAIL_SUCCESS,
  UPDATE_PASSWORD_SUCCESS,
  ADD_TO_COACH_ACCESS,
  DISABLE_COACH_ACCESS,
  REMOVE_FROM_COACH_ACCESS,
  UPDATE_COACH_ACCESS,
  UPDATE_PENDING_PERMISSIONS,
} from "./types";

import { toastError } from "./toastActions.js";
import {
  userMetricsDataModalVisible,
  coachNotificationPermissionsModalVisible,
} from "./appActions.js";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { registerForPushNotificationsAsync } from '../utils/notifications';


const loginWithEmail = (user) => {
  return {
    type: LOGIN_WITH_EMAIL,
    payload: user,
  };
};

const updateProfileInfo = (firstName, lastName) => {
  return {
    type: UPDATE_PROFILE,
    payload: [firstName, lastName],
  };
};

const signupWithEmail = (user) => {
  return {
    type: SIGNUP_WITH_EMAIL,
    payload: user,
  };
};

const logout = () => {
  return {
    type: LOGOUT,
  };
};

// password
export const updatePasswordSuccess = () => {
  return {
    type: UPDATE_PASSWORD_SUCCESS,
  };
};

export const updateUserMetricsData = (userMetricsData) => {
  return {
    type: UPDATE_USER_METRICS_DATA,
    payload: userMetricsData,
  };
};

export const addToCoachAccess = (coach) => {
  return {
    type: ADD_TO_COACH_ACCESS,
    payload: coach,
  };
};

export const disableCoachAccess = (coach) => {
  return {
    type: DISABLE_COACH_ACCESS,
    payload: coach,
  };
};

export const removeFromCoachAccess = (coach) => {
  return {
    type: REMOVE_FROM_COACH_ACCESS,
    payload: coach,
  };
};

export const updateCoachAccess = (coachList) => {
  return {
    type: UPDATE_COACH_ACCESS,
    payload: coachList,
  };
};

export const updatePendingPermissions = (pendingPermissions) => {
  return {
    type: UPDATE_PENDING_PERMISSIONS,
    payload: pendingPermissions,
  };
};

export const updateEmailData = (newEmail) => {
  return {
    type: UPDATE_EMAIL_SUCCESS,
    payload: newEmail,
  };
};

export const startLogout = () => {
  return async (dispatch) => {
    try {

      // clear Firestore + local token first
      await dispatch(clearPushTokenOnLogout()); 

      const uidBefore = await getUID();
      console.log("UID before logout: ", uidBefore);

      await auth.signOut();

      await clearUID();
      await clearMetrics();
      await clearFirstName();
      await clearLastName();
      await clearEmail();

      const uidAfter = await getUID();
      console.log("UID after logout: ", uidAfter);

      dispatch(logout());
      dispatch(toastError("User logged out!"));
    } catch (error) {
      console.log("Error logging out!");
      console.log(error);
    };
  };
};


// export const startLogout = () => {
//   return (dispatch) => {
//     auth
//       .signOut()
//       .then(() => {
//         dispatch(logout());
//         dispatch(toastError("User logged out!"));
//       })
//       .catch((error) => {
//         console.log("Error logging out!");

//         console.log(error);
//       });
//   };
// };

//   const unsubscribe = auth.onAuthStateChanged((user) => {
//     if (user) {
//       // navigation.navigate("HomeScreen");
//     }
//   });

export const startUpdateProfile = (firstName, lastName) => {
  // remove spaces from first and last name
  firstName = firstName.replace(/\s/g, "");
  lastName = lastName.replace(/\s/g, "");

  console.log("startUpdateProfile()")
  return (dispatch) => {
    updateProfile(auth.currentUser, {
      displayName: `${firstName} ${lastName}`,
    })
      .then(() => {
        console.log(auth.currentUser);
        storeFirstName(firstName);
        storeLastName(lastName);
        dispatch(updateProfileInfo(firstName, lastName));
        console.log("updateProfileInfo()")
      })
      .catch((error) => {
        console.log(error);
        dispatch(toastError("Error updating profile!"));
      });
  };
};



// export const startUpdateUserData = (userData) => {
//   console.log("startUpdateUserData called with", userData);
//   return async (dispatch) => {
//     try {
//       await setDoc(doc(database, "Users", auth.currentUser.uid), userData);
//       console.log("User data added to database successfully!");
//       dispatch(updateUserMetricsData(userData));
//       // Store the user metrics data in the local storage
//       storeMetrics(userData);
//     } catch (e) {
//       console.log(
//         "Error adding user data to database! There might be no data to add."
//       );
//       console.log(e);
//     }
//   };
// };

export const startUpdateUserData = (userData) => {
  console.log("startUpdateUserData called with", userData);
  return async (dispatch) => {
    try {
      const userDocRef = doc(database, "Users", auth.currentUser.uid);

      // Use updateDoc instead of setDoc to only update specific fields
      await updateDoc(userDocRef, userData);
      
      console.log("User data updated in the database successfully!");
      dispatch(updateUserMetricsData(userData));

      // Optionally store the updated user metrics data in local storage
      storeMetrics(userData);
    } catch (e) {
      console.log("Error updating user data in the database!");
      console.log(e);
    }
  };
};


export const startLoadUserData = () => {
  return async (dispatch) => {
    try {
      console.log("startLoadUserData - START")
      // console.log(database)
      // console.log(auth.currentUser.uid)
      const userDocRef = doc(database, "Users", auth.currentUser.uid);
      console.log("doc works")
      console.log("uid: " + auth.currentUser.uid)
      const userDoc = await getDoc(userDocRef);
      console.log("getDoc works")
      console.log(userDoc)

      if (userDoc.exists()) {
        console.log("userDoc exists")
        const userDataFromFirebase = userDoc.data();
        console.log("useDoc.data() works")
        dispatch(updateUserMetricsData(userDataFromFirebase));
        console.log("User data loaded from database successfully!");
      } else {
        console.log("User data doesn't exist in the database!");
      }
    } catch (e) {
      console.log("Error loading user data from database!");
      console.log(e);
    }
  };
};

// export const updateUserData = (userData, uid) => {
//   console.log("updateUserData called with", userData, "and uid", uid);
//   return async (dispatch) => {
//     try {
//       const userDocRef = doc(database, "Users", uid);
//       const userDoc = await getDoc(userDocRef);

//       if (userDoc.exists()) {
//         // If the document exists, update it
//         await updateDoc(userDocRef, userData);
//         dispatch(toastInfo("Your edits have been saved."));
//         console.log("User data edited in the database successfully!");
//       } else {
//         // If the document doesn't exist, create it using setDoc
//         await setDoc(userDocRef, userData);
//         console.log("User data added to database successfully!");
//       }
//     } catch (e) {
//       console.log("Error updating user data in the database!");
//       console.error(e);
//     }
//   };
// };

export const startSignupWithEmail = (email, password, firstName, lastName) => {
  return (dispatch) => {
    return createUserWithEmailAndPassword(auth, email, password)
      .then((userCredential) => {
        const user = userCredential.user;

        // Set the initial user data in Firestore
        const initialUserData = {
          firstName: firstName,
          lastName: lastName,
          email: user.email,
          createdAt: new Date(),
          pendingPermissions: [],
          coachList: [],
          disabledCoachList: [],
        };

        // Save the user data upon sign-up using setDoc
        setDoc(doc(database, "Users", user.uid), initialUserData)
          .then(() => {
            console.log("User data saved to Firestore successfully.");
            storeUID(user.uid); // store the user UID securely in local storages
            storeFirstName(firstName);
            storeLastName(lastName);
            storeEmail(email);
            
            // Store user metrics in local storage
            //storeMetrics(initialUserData);  // Save the initial data in AsyncStorage
            
          })
          .catch((error) => {
            console.error("Error saving user data to Firestore:", error);
          });

        // Dispatch actions to update profile and show metrics modal
        dispatch(startUpdateProfile(firstName, lastName));  // Assuming you already have this action
        dispatch(userMetricsDataModalVisible(true, true));
        dispatch(signupWithEmail({ uuid: user.uid, firstName, lastName, email: user.email }));

        return user;  // return user so we can chain a promise in the component
      })
      .catch((error) => {
        dispatch(toastError(firebaseErrorsMessages[error.code]));
        throw error;  // important to propagate the error
      });
  };
};


export const startLoginWithEmail = (email, password) => {
  console.log(email)
  console.log(password)
  return (dispatch) => {
    return signInWithEmailAndPassword(auth, email, password)
      .then((userCredential) => {
        const user = userCredential.user;

        console.log(user);

        storeUID(user.uid); // store the user UID securely in local storages
        storeFirstName(user.displayName?.split(" ")[0]);
        storeLastName(user.displayName?.split(" ")[1]);
        storeEmail(user.email);

        console.log("Logged in successfully!");
        console.log(user);

        // load the user data from the database
        dispatch(startLoadUserData());

        dispatch(
          loginWithEmail({
            uuid: user.uid,
            firstName: user.displayName?.split(" ")[0],
            lastName: user.displayName?.split(" ")[1],
            email: user.email,
          })
        );
        return user;
      })
      .catch((error) => {
        dispatch(toastError(firebaseErrorsMessages[error.code]));
        throw error;
      });
  };
};

// Function to restore UUID from AsyncStorage
export const restoreUUID = () => {
  return async (dispatch) => {
    try {
      const storedUID = await getUID();
      const firstName = await getFirstName();
      const lastName = await getLastName();
      const email = await getEmail();

      if (storedUID) {
        // Dispatch the login action to update the UUID in Redux store
        dispatch(
          loginWithEmail({
            uuid: storedUID,
            firstName: firstName || null,
            lastName: lastName || null,
            email: email || null,
          })
        );
        console.log("UUID and user info restored successfully:", {
          uuid: storedUID,
          firstName,
          lastName,
          email,
        });
        // dispatch(
        //   loginWithEmail({
        //     uuid: storedUID,
        //     firstName: null,  // If needed, fetch other user info from Firestore or AsyncStorage
        //     lastName: null,
        //     email: null,
        //   })
        // );
        console.log("UUID restored successfully:", storedUID);
      } else {
        console.log("No UUID found in AsyncStorage.");
      }
    } catch (error) {
      console.error("Error restoring UUID:", error);
    }
  };
};

export const fetchUserData = async (database, uid) => {
  try {
    const userDocRef = doc(database, "Users", uid);
    const userDoc = await getDoc(userDocRef);

    if (userDoc.exists()) {
      const userDataFromFirebase = userDoc.data();
      return userDataFromFirebase;
    } else {
      return null;
    }
  } catch (error) {
    console.error("Error fetching user data:", error);
  }
};

export const startSnedPasswordReserEmail = (email) => {
  sendPasswordResetEmail(auth, email)
    .then(() => {
      console.log("###### Password reset email sent!");
    })
    .catch((error) => {
      console.log(error);
      // console.log("###### Error sending password reset email!");
    });
};

// export const reauthenticate = (currentPassword) => {
//   const user = auth.currentUser;
//   const cred = EmailAuthProvider.credential(user.email, currentPassword);
//   try {
//     reauthenticateWithCredential(user, cred);
//     dispatch(setReauthenticationStatus(true));
//     console.log("Reauthentication success");
//   } catch (error) {
//     dispatch(toastError(firebaseErrorsMessages[error.code]));
//     dispatch(setReauthenticationStatus(false));
//   }
// };

export const reauthenticate = (currentPassword) => {
  return async (dispatch) => {
    try {
      const user = auth.currentUser;
      if (currentPassword) {
        cred = EmailAuthProvider.credential(user.email, currentPassword);
        await reauthenticateWithCredential(user, cred);
        console.log("Reauthentication success");
        return true;
      } else {
        dispatch(toastError("Current password is required."));
        return false;
      }
    } catch (error) {
      dispatch(toastError(firebaseErrorsMessages[error.code]));
      console.log("Reauthentication failure");
      return false;
    }
  };
};

export const updateUserPassword = (newPassword) => {
  return (dispatch) => {
    const user = auth.currentUser;
    try {
      updatePassword(user, newPassword);
      console.log("Password update success");
    } catch (error) {
      dispatch(toastError(firebaseErrorsMessages[error.code]));
      console.log("Password update failure");
    }
  };
};

export const updateUserEmail = (newEmail) => {
  return (dispatch) => {
    const user = auth.currentUser;
    if (user) {
      updateEmail(user, newEmail)
        .then(() => {
          storeEmail(newEmail);
          dispatch(updateEmailData(newEmail));
          console.log("Email update success.");
        })
        .catch((error) => {
          dispatch(toastError(firebaseErrorsMessages[error.code]));
          return false;
        });
    }
  };
};

export const deleteAccount = () => {
  return async (dispatch) => {
    try {
      console.log("deleteAccount()")

      const user = auth.currentUser;
      const uid = user.uid;
      const docRef = doc(database, "Users", uid);

      // const uidBefore = await getUID();
      // console.log("UID before account deletion: ", uidBefore);

      await user.delete();

      await clearUID();
      await clearMetrics();
      await clearFirstName();
      await clearLastName();
      await clearEmail();

      // const uidAfter = await getUID();
      // console.log("UID after account deletion: ", uidAfter);

      console.log("User deleted successfully.");

      await deleteDoc(docRef);
      console.log("Document deleted successfully.");

      await auth.signOut();



      dispatch(logout());
      dispatch(toastError("User account has been deleted"));
      console.log("User signed out successfully.");
    } catch (error) {
      console.error("Error deleting account:", error);
      dispatch(toastError(error.message || "An error occurred."));
    }
  };
};






// Register & save Expo push token (To Replace the one in App.js later)
// export const startRegisterPushToken = () => {
//   return async (dispatch) => {
//     try {
//       const token = await registerForPushNotificationsAsync();
//       if (!token) return;
//       console.log('token: ',token);
//       const userRef = doc(database, 'Users', auth.currentUser.uid);
//       await updateDoc(userRef, { expoPushToken: token }); // or expoPushTokens: arrayUnion(token)
//       await storeToken(token);
//     } catch (err) {
//       console.error('startRegisterPushToken error:', err);
//     }
//   };
// };
// export const startRegisterPushToken = () => {
//   return async (dispatch) => {
//     try {
//       const token = await registerForPushNotificationsAsync();
//       if (!token) return;
//       console.log('token: ', token);

//       const user = auth.currentUser;
//       if (!user || !user.uid) {
//         console.warn('startRegisterPushToken: No authenticated user');
//         return;
//       }

//       const userRef = doc(database, 'Users', user.uid);
//       await updateDoc(userRef, { expoPushToken: token }); // or arrayUnion(token)
//       await storeToken(token);
//     } catch (err) {
//       console.error('startRegisterPushToken error:', err);
//     }
//   };
// };
export const startRegisterPushToken = () => {
  return async (dispatch) => {
    try {
      const token = await registerForPushNotificationsAsync();
      if (!token) return null;
      console.log('token: ', token);

      const user = auth.currentUser;
      if (!user || !user.uid) {
        console.warn('startRegisterPushToken: No authenticated user');
        return null;
      }

      const userRef = doc(database, 'Users', user.uid);
      await updateDoc(userRef, { expoPushToken: token }); // or arrayUnion(token)
      await storeToken(token);

      return token;
    } catch (err) {
      console.error('startRegisterPushToken error:', err);
      return null;
    }
  };
};

// Clear token on logout (or call inside startLogout before clearing local storage)
export const clearPushTokenOnLogout = () => {
  return async () => {
    try {
      const userRef = doc(database, 'Users', auth.currentUser.uid);
      // If you store a single token:
      await updateDoc(userRef, { expoPushToken: null });

      // If you store an array of tokens, switch to:
      // const token = await getToken();
      // if (token) await updateDoc(userRef, { expoPushTokens: arrayRemove(token) });

      await clearToken();
    } catch (err) {
      console.error('clearPushTokenOnLogout error:', err);
    }
  };
};








/**
 * Turn a Users document's pendingPermissions (an array of coach
 * DocumentReferences written by the coaching dashboard) into coach objects.
 *
 * - Drops duplicates (the dashboard can add the same coach twice).
 * - Drops coaches the athlete has already approved (they're in coachList),
 *   so an invite that was accepted elsewhere never shows up as "pending".
 * - Drops references whose coach document no longer exists.
 *
 * @param {object} userData Users/{uid} document data
 * @returns {Promise<Array<{coachId: string, firstName: string, lastName: string, ref: object}>>}
 */
export const resolvePendingCoaches = async (userData = {}) => {
  const approvedPaths = new Set(
    (userData.coachList || []).filter(Boolean).map((ref) => ref.path)
  );
  const seen = new Set();
  const pendingRefs = (userData.pendingPermissions || []).filter((ref) => {
    if (!ref || !ref.path || approvedPaths.has(ref.path) || seen.has(ref.path)) {
      return false;
    }
    seen.add(ref.path);
    return true;
  });

  const resolved = await Promise.all(
    pendingRefs.map(async (coachRef) => {
      try {
        const coachDocSnap = await getDoc(coachRef);
        if (!coachDocSnap.exists()) {
          console.log("Coach document not found for reference:", coachRef.path);
          return null;
        }
        const coachData = coachDocSnap.data();
        return {
          coachId: coachRef.id,
          firstName: coachData.firstName || "Unknown",
          lastName: coachData.lastName || "",
          ref: coachRef,
        };
      } catch (error) {
        console.error("Error resolving coach reference:", error);
        return null;
      }
    })
  );
  return resolved.filter((coach) => coach !== null);
};

/**
 * One-off read of the signed-in athlete's pending coach invitations.
 * Updates Redux and resolves with the list so callers can decide whether to
 * open the permissions modal.
 */
export const fetchPendingPermissions = () => {
  return async (dispatch) => {
    try {
      const user = auth.currentUser;
      if (!user) return [];
      const userDocSnap = await getDoc(doc(database, "Users", user.uid));
      if (!userDocSnap.exists()) {
        console.log("No user document found!");
        return [];
      }
      const pendingCoaches = await resolvePendingCoaches(userDocSnap.data());
      dispatch(updatePendingPermissions(pendingCoaches));
      return pendingCoaches;
    } catch (e) {
      console.error("Error fetching pending permissions:", e);
      return [];
    }
  };
};

/**
 * Real-time listener on Users/{uid}. Keeps Redux's pendingPermissions in sync
 * with Firestore and drives the coach permissions popup:
 * - opens it when a coach invitation appears that wasn't pending before
 *   (including invitations already waiting when the app starts),
 * - closes it once nothing is pending (e.g. accepted from Settings).
 *
 * @param {string} uid signed-in athlete's uid
 * @returns {Function} unsubscribe
 */
export const startPendingPermissionsListener = (uid) => {
  return (dispatch) => {
    let knownCoachIds = new Set();
    let latestSnapshot = 0;
    return onSnapshot(
      doc(database, "Users", uid),
      async (snapshot) => {
        const snapshotNumber = ++latestSnapshot;
        const pendingCoaches = snapshot.exists()
          ? await resolvePendingCoaches(snapshot.data())
          : [];
        // A newer snapshot arrived while this one was resolving; let it win.
        if (snapshotNumber !== latestSnapshot) return;

        dispatch(updatePendingPermissions(pendingCoaches));
        const hasNewInvite = pendingCoaches.some(
          (coach) => !knownCoachIds.has(coach.coachId)
        );
        knownCoachIds = new Set(pendingCoaches.map((coach) => coach.coachId));

        if (pendingCoaches.length === 0) {
          dispatch(coachNotificationPermissionsModalVisible(false));
        } else if (hasNewInvite) {
          dispatch(coachNotificationPermissionsModalVisible(true));
        }
      },
      (error) => console.error("Pending permissions listener error:", error)
    );
  };
};

/**
 * Accept a coach's invitation. Everything is written in a single batch, so
 * the two accounts are either fully linked or not touched at all:
 * - athlete Users/{uid}:   coachList += coach, pendingPermissions -= coach
 * - coach Users/{coachId}: authorizedAthletes += athlete (what the dashboard reads)
 * - Invitations/*:         matching pending invites -> status "accepted"
 *
 * @param {{coachId: string, firstName?: string, lastName?: string, ref: object}} coach
 */
export const startAcceptCoachInvitation = (coach) => {
  return async (dispatch, getState) => {
    const user = auth.currentUser;
    if (!user) throw new Error("No signed-in user");

    const athleteRef = doc(database, "Users", user.uid);
    const coachRef = coach.ref || doc(database, "Users", coach.coachId);
    const athleteEmail = (user.email || "").trim().toLowerCase();

    const pendingInvites = await getDocs(
      query(
        collection(database, "Invitations"),
        where("coachId", "==", coach.coachId),
        where("status", "==", "pending")
      )
    );

    const batch = writeBatch(database);
    batch.update(athleteRef, {
      coachList: arrayUnion(coachRef),
      pendingPermissions: arrayRemove(coachRef),
    });
    batch.update(coachRef, {
      authorizedAthletes: arrayUnion(athleteRef),
    });
    pendingInvites.forEach((inviteSnap) => {
      const invite = inviteSnap.data();
      const isForThisAthlete =
        invite.athleteId === user.uid ||
        (invite.athleteEmail || "").trim().toLowerCase() === athleteEmail;
      if (isForThisAthlete) {
        batch.update(inviteSnap.ref, {
          status: "accepted",
          athleteId: user.uid,
          respondedAt: serverTimestamp(),
        });
      }
    });
    await batch.commit();

    const remaining = getState().user.pendingPermissions.filter(
      (pendingCoach) => pendingCoach.coachId !== coach.coachId
    );
    dispatch(updatePendingPermissions(remaining));
    dispatch(addToCoachAccess(coach));
    console.log(`Accepted invitation from coach ${coach.coachId}.`);
  };
};

export const removeFromPendingPermissions = (coach, updatedPendingPermissions) => {
  return async (dispatch) => {
    try {
      const { uid } = auth.currentUser;
      const userDocRef = doc(database, "Users", uid);
      // Atomically remove the coachId from pendingPermissions
      console.log("Removing Coach Ref", coach.ref);
      await updateDoc(userDocRef, {
        pendingPermissions: arrayRemove(coach.ref),
      });
      // Dispatch to update state with the new pending permissions list
      dispatch(updatePendingPermissions(updatedPendingPermissions));
      
    } catch (err) {
      console.error("Error removing from pendingPermissions:", err);
    }
  };
};

/**
 * Coaches the athlete has paused ("Stop" in Settings → Approved Coaches),
 * stored in Users/{uid}.disabledCoachList (the field signup creates; it used
 * to be read back as `CoachListDisabled`, so paused coaches always looked active).
 */
const getDisabledCoachRefs = (userData = {}) =>
  (userData.disabledCoachList || []).filter(Boolean);

export const fetchCoachAccess = () => {
  return async (dispatch) => {
    try {
      const user = auth.currentUser;
      if (!user) return [];
      const userDocSnap = await getDoc(doc(database, "Users", user.uid));
      if (!userDocSnap.exists()) {
        console.log("No user document found!");
        return [];
      }
      const userData = userDocSnap.data();
      const disabledPaths = new Set(getDisabledCoachRefs(userData).map((ref) => ref.path));
      const seen = new Set();
      const coachRefs = (userData.coachList || []).filter((ref) => {
        if (!ref || !ref.path || seen.has(ref.path)) return false;
        seen.add(ref.path);
        return true;
      });
      const resolvedCoaches = await Promise.all(
        coachRefs.map(async (coachRef) => {
          try {
            const coachDocSnap = await getDoc(coachRef);
            if (!coachDocSnap.exists()) {
              console.log("Coach document not found for reference:", coachRef.path);
              return null;
            }
            const coachData = coachDocSnap.data();
            return {
              coachId: coachRef.id,
              firstName: coachData.firstName || "Unknown",
              lastName: coachData.lastName || "",
              ref: coachRef,
              sharingEnabled: !disabledPaths.has(coachRef.path),
            };
          } catch (error) {
            console.error("Error resolving coach reference:", error);
            return null;
          }
        })
      );
      const validCoaches = resolvedCoaches.filter((coach) => coach !== null);
      dispatch(updateCoachAccess(validCoaches));
      return validCoaches;
    } catch (e) {
      console.error("Error fetching coach access:", e);
      return [];
    }
  };
};

/**
 * Pause or resume an approved coach's access ("Stop" / "Share").
 *
 * The dashboard decides which athletes a coach can see from the coach's
 * `authorizedAthletes`, so that is what actually grants or removes access:
 * - Stop:  coach.authorizedAthletes -= athlete, athlete.disabledCoachList += coach
 * - Share: coach.authorizedAthletes += athlete, athlete.disabledCoachList -= coach
 * The coach stays in the athlete's coachList, so sharing can be resumed.
 * Both documents are updated in one batch.
 *
 * @param {{coachId: string, ref?: object}} coach
 * @param {boolean} enabled true to share, false to stop sharing
 */
export const startSetCoachSharing = (coach, enabled) => {
  return async (dispatch, getState) => {
    const user = auth.currentUser;
    if (!user) throw new Error("No signed-in user");
    const athleteRef = doc(database, "Users", user.uid);
    const coachRef = coach.ref || doc(database, "Users", coach.coachId);

    const batch = writeBatch(database);
    batch.update(athleteRef, {
      disabledCoachList: enabled ? arrayRemove(coachRef) : arrayUnion(coachRef),
    });
    const coachSnap = await getDoc(coachRef);
    if (coachSnap.exists()) {
      batch.update(coachRef, {
        authorizedAthletes: enabled ? arrayUnion(athleteRef) : arrayRemove(athleteRef),
      });
    }
    await batch.commit();

    dispatch(
      updateCoachAccess(
        getState().user.coachAccess.map((c) =>
          c.coachId === coach.coachId ? { ...c, sharingEnabled: enabled } : c
        )
      )
    );
    console.log(`${enabled ? "Resumed" : "Stopped"} sharing with coach ${coach.coachId}.`);
  };
};

export const startAddToCoachAccess = (coach) => {
  return async (dispatch) => {
    try {
      const { uid } = auth.currentUser;
      const userDocRef = doc(database, "Users", uid);
      // Atomically add the coachId to coachList
      await updateDoc(userDocRef, {
        coachList: arrayUnion(coach.ref),
      });
      // Dispatch Redux action to update the state
      dispatch(addToCoachAccess(coach));
      //dispatch({ type: "ADD_TO_COACH_ACCESS", payload: coachId });
      console.log(`Added ${coach.firstName} ${coach.lastName} to coachList.`);
    } catch (err) {
      console.error("Error adding to coach list:", err);
    }
  };
};

// export const startDisableCoachAccess = (coach) => {
//   return async (dispatch) => {
//     try {
//       const { uid } = auth.currentUser;
//       const userDocRef = doc(database, "Users", uid);
//       await updateDoc(userDocRef, {
//         coachListDisabled: arrayUnion(coach.ref),
//       });
//       // Dispatch Redux action to update the state
//       dispatch(disableCoachAccess(coach));
//       console.log(`Added ${coach.firstName} ${coach.lastName} to coachListDisabled.`);
//       // Remove from CoachAccess
//       dispatch(deleteFromCoachAccess(coach));
//     } catch (err) {
//       console.error("Error adding to disable coach list:", err);
//     }
//   };
// };

/**
 * Remove an approved coach entirely ("Delete" in Settings → Approved Coaches).
 * One batch updates:
 * - athlete Users/{uid}: coachList, disabledCoachList and pendingPermissions -= coach
 * - coach Users/{coachId}: authorizedAthletes -= athlete (removes dashboard access)
 * - Invitations/*: this athlete's "accepted" invites from the coach -> "revoked"
 * The coach can invite the athlete again afterwards.
 *
 * @param {{coachId: string, ref?: object}} coach
 */
export const deleteFromCoachAccess = (coach) => {
  return async (dispatch) => {
    const user = auth.currentUser;
    if (!user) throw new Error("No signed-in user");
    const athleteRef = doc(database, "Users", user.uid);
    const coachRef = coach.ref || doc(database, "Users", coach.coachId);
    const athleteEmail = (user.email || "").trim().toLowerCase();

    const [coachSnap, acceptedInvites] = await Promise.all([
      getDoc(coachRef),
      getDocs(
        query(
          collection(database, "Invitations"),
          where("coachId", "==", coach.coachId),
          where("status", "==", "accepted")
        )
      ),
    ]);

    const batch = writeBatch(database);
    batch.update(athleteRef, {
      coachList: arrayRemove(coachRef),
      disabledCoachList: arrayRemove(coachRef),
      pendingPermissions: arrayRemove(coachRef),
    });
    if (coachSnap.exists()) {
      batch.update(coachRef, { authorizedAthletes: arrayRemove(athleteRef) });
    }
    acceptedInvites.forEach((inviteSnap) => {
      const invite = inviteSnap.data();
      const isForThisAthlete =
        invite.athleteId === user.uid ||
        (invite.athleteEmail || "").trim().toLowerCase() === athleteEmail;
      if (isForThisAthlete) {
        batch.update(inviteSnap.ref, { status: "revoked", revokedAt: serverTimestamp() });
      }
    });
    await batch.commit();

    dispatch(removeFromCoachAccess(coach));
    console.log(`Removed coach ${coach.coachId} from Coach Access.`);
  };
};

export const querySleepData = async (startDate, endDate) => {
  try {
    //get the user ID
    const userId = auth.currentUser.uid;

    //make a reference to the doc with the user ID
    const userRef = doc(database, "Users", userId);

    // create a query to filter documents within the date range
    const dataQuery = query(
      collection(userRef, "SleepData"),
      where("startDate", ">=", startDate),
      where("startDate", "<=", endDate),
      orderBy("startDate", "asc")
    );

    // Execute the query to get the result
    const dataSnapshot = await getDocs(dataQuery);

    const fetchedData = [];
    dataSnapshot.forEach((doc) => {
      const data = doc.data();
      if (data.endDate >= startDate && data.endDate <= endDate) {
        fetchedData.push({ ...data });
      }
    });

    return fetchedData;
  } catch (error) {
    console.error("Error fetching data: ", error);
    return [];
  }
};

export const queryHeartRateData = async (startDate, endDate) => {
  try {
    //get the user ID
    const userId = auth.currentUser.uid;

    //make a reference to the doc with the user ID
    const userRef = doc(database, "Users", userId);

    // Create a query to filter documents within the date range
    const dataQuery = query(
      collection(userRef, "HeartRateData"),
      where("date", ">=", startDate),
      where("date", "<=", endDate)
    );

    // execute the query to get the result
    const dataSnapshot = await getDocs(dataQuery);

    // get the documents
    const fetchedData = [];
    dataSnapshot.forEach((doc) => {
      fetchedData.push({ ...doc.data() });
    });

    return fetchedData;
  } catch (error) {
    console.error("Error fetching data: ", error);
    return [];
  }
};




