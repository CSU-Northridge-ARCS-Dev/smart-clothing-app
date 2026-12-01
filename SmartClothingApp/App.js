import React, { useEffect, useState } from "react";
import { SafeAreaView } from "react-native";
import { PaperProvider } from "react-native-paper";
import { NavigationContainer } from "@react-navigation/native";
import { Provider as StoreProvider } from "react-redux";
import * as Notifications from "expo-notifications";

import AppRouter from "./src/navigation";
import { useAppFonts } from "./src/hooks/useAppFonts";
import { AppTheme } from "./src/constants/themes";
import configureStore from "./src/store";
import { AppToast } from "./src/components";
import { auth, database } from "./firebaseConfig.js";
import { getUID, getMetrics, storeToken } from "./src/utils/localStorage.js";
import { onAuthStateChanged } from "firebase/auth";


import {
  startLoadUserData,
  updateUserMetricsData,
  restoreUUID,
  fetchPendingPermissions,
  startRegisterPushToken,
  startPendingPermissionsListener,
} from "./src/actions/userActions.js";
import SplashScreen from "react-native-splash-screen";
import {
  registerForPushNotificationsAsync,
  sendNotification,
} from "./src/utils/notifications.js";
import NotificationPermissionsModal from "./src/components/NotificationPermissionsModal/index.jsx";
import { coachNotificationPermissionsModalVisible } from "./src/actions/appActions.js";
import { GestureHandlerRootView } from 'react-native-gesture-handler';

// Configure notifications
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

const store = configureStore();

// Unsubscribe function for the real-time pending-coach listener (Users/{uid}).
let stopPendingPermissionsListener = null;
const stopListeningForCoachInvites = () => {
  if (stopPendingPermissionsListener) {
    stopPendingPermissionsListener();
    stopPendingPermissionsListener = null;
  }
};

export default function App() {
  const [isLoading, setLoading] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  const [isNotificationModalVisible, setNotificationModalVisible] = useState(false);
  // const [coachName, setCoachName] = useState("");
  // const [coachId, setCoachId] = useState("");
  const [user, setUser] = useState([]);


  // const lastNotificationResponse = Notifications.useLastNotificationResponse();


  const checkUID = async () => {
    try {
      const storedUID = await getUID();
      if (storedUID) {
        console.log("Stored UID found:", storedUID);
        return storedUID;
      } else {
        console.log("No stored UID found");
        return null;
      }
    } catch (error) {
      console.error("Error checking stored UID:", error);
    }
  };

  const checkMetrics = async () => {
    try {
      const storedMetrics = await getMetrics();
      if (storedMetrics) {
        console.log("Stored metrics found:", storedMetrics);
        store.dispatch(updateUserMetricsData(storedMetrics));
      } else {
        console.log("No stored metrics, loading from Firestore");
        store.dispatch(startLoadUserData());
      }
    } catch (error) {
      console.error("Error checking stored metrics:", error);
    }
  };

  const registerForPushNotifications = async () => {
    try {
      // const token = await registerForPushNotificationsAsync();
      // if (token) {
      //   console.log("Expo push token:", token);
      //   await storeToken(token);
      //   // sendNotification("Welcome to the app!", token);
      // }
      await store.dispatch(startRegisterPushToken());
    } catch (error) {
      console.error("Error registering for push notifications:", error);
    }
  };

  // Tapping a coach-invite push notification: re-read the pending list from
  // Firestore and only open the popup if something is actually pending, so an
  // old notification for an invite that was already accepted can't open an
  // empty popup.
  const handleNotificationResponse = async (response) => {
    if (response?.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) {
      return;
    }
    const data = response?.notification?.request?.content?.data;
    if (!data) {
      console.error("Notification data is missing:", response);
      return;
    }
    if (data.screen === "Home" && data.showPermissionsModal && auth.currentUser) {
      const pendingCoaches = await store.dispatch(fetchPendingPermissions());
      if (pendingCoaches.length > 0) {
        store.dispatch(coachNotificationPermissionsModalVisible(true));
      }
    }
  };

  useEffect(() => {
    const notificationListener = Notifications.addNotificationReceivedListener((notification) => {
      console.log("Notification received:", notification);
    });
    const responseListener = Notifications.addNotificationResponseReceivedListener((response) => {
      console.log("Response received:", response);
      handleNotificationResponse(response);
    });
    return () => {
      Notifications.removeNotificationSubscription(notificationListener);
      Notifications.removeNotificationSubscription(responseListener);
    };
  }, [isNotificationModalVisible]);

  

//


  useEffect(() => {
    // App opened by tapping a notification while it was closed.
    // getLastNotificationResponseAsync returns a Promise; it was not awaited
    // before, so this always threw on startup.
    const checkLastNotificationResponse = async () => {
      try {
        const lastNotificationResponse =
          await Notifications.getLastNotificationResponseAsync();
        if (lastNotificationResponse) {
          handleNotificationResponse(lastNotificationResponse);
        }
      } catch (error) {
        console.error("Error reading last notification response:", error);
      }
    };
    checkLastNotificationResponse();
  }, []);

  useEffect(() => {
    const loadAppResources = async () => {
      //setLoading(true);
      const loadFont = async () => {
        const fontsLoaded = await useAppFonts();
        console.log("Fonts loaded:", fontsLoaded);
      };
      
      const checkAuthState = async () => {
        return new Promise((resolve) => {
          const unsubscribe = onAuthStateChanged(auth, async (user) => {
            if (user) {
              setUser(user);
              console.log("User is logged in:", user.uid);
              const storedUID = await checkUID();
              if (storedUID) {
                store.dispatch(restoreUUID(storedUID));
                console.log("User UUID restored");
                setIsLoggedIn(true);
              } else {
                console.log("User UUID not restored");
                setIsLoggedIn(false);
                setUser([]);
              }
              checkMetrics();
              // Watch Users/{uid} so a coach invitation opens the permissions
              // popup as soon as it arrives, not only on the next app start.
              stopListeningForCoachInvites();
              stopPendingPermissionsListener = store.dispatch(
                startPendingPermissionsListener(user.uid)
              );
            } else {
              console.log("No user is logged in");
              stopListeningForCoachInvites();
              //setIsLoggedIn(false);
              await checkUID();
              checkMetrics();
            }
            resolve();
          });
          return unsubscribe;
        });
      };
      await Promise.all([loadFont(), checkAuthState()]);
      setLoading(false);
      registerForPushNotifications();
      //setTimeout(() => setLoading(false), 500);
      //registerForPushNotifications();
      
    };
    loadAppResources();
  }, []);
  
  return (
    <>
      {!isLoading && (
        <SafeAreaView style={{ flex: 1 }}>
          <StoreProvider store={store}>
            <PaperProvider theme={AppTheme}>
              <GestureHandlerRootView style={{ flex: 1 }}>
                <NavigationContainer>
                  <AppRouter />
                </NavigationContainer>
                <NotificationPermissionsModal />
                <AppToast />
              </GestureHandlerRootView>
            </PaperProvider>
          </StoreProvider>
        </SafeAreaView>
      )}
    </>
  );
}


// // Handle notifications when the app is killed
//     (async () => {
//       const lastNotification = await Notifications.getLastNotificationResponseAsync();
//       if(lastNotification) {
//         const { screen, showPermissionsModal, coachName } = lastNotification.notification.request.content.data;

//         // if(screen === "SettingsScreen" && showPermissionsModal) {
//         //   navigation.navigate(screen, {
//         //     showModal: "PermissionsModal",
//         //     coachName: coachName,
//         //   });
//         // }
//       }
//     })();