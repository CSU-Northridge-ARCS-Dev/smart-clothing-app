import React, { useState, useEffect } from "react";
import { Modal, View, StyleSheet, Text, FlatList, TouchableOpacity } from "react-native";
import { Switch, Button, HelperText } from "react-native-paper";
import { AppColor, AppFonts } from "../../constants/themes";
import { useDispatch, useSelector } from "react-redux";
import {
  startAcceptCoachInvitation,
  fetchPendingPermissions,
  fetchCoachAccess,
  startSetCoachSharing,
  deleteFromCoachAccess,
} from "../../actions/userActions";
import { Swipeable } from 'react-native-gesture-handler';
import Animated  from 'react-native-reanimated'; 
import CoachAccessSwipeAction from "./CoachAccessSwipeAction";


const PermissionsModal = ({ visible, closeModal }) => {
  const dispatch = useDispatch();
  const [healthDataPermission, setHealthDataPermission] = useState(false);
  const [coachDataPermission, setCoachDataPermission] = useState(false);
  const [error, setError] = useState("");

  const pendingCoachPermissions = useSelector((state) => state.user.pendingPermissions);
  const currentCoachAccess = useSelector((state) => state.user.coachAccess);

  const [permissions, setPermissions] = useState({});
  // Approved-coach changes are only staged here; nothing is written to
  // Firestore until "Save Changes". Cancel / back discards them.
  const [coachAccessPermissions, setCoachAccessPermissions] = useState({});
  const [coachesToRemove, setCoachesToRemove] = useState({});
  const [isSaving, setIsSaving] = useState(false);

  const [activeCoach, setActiveCoach] = useState(null);  
  const [fetchData, setFetchData] = useState(true);





  useEffect(() => {
    if (visible && fetchData) {
      console.log("Fetching Pending Permissions and Coach Access...");
      dispatch(fetchPendingPermissions());
      dispatch(fetchCoachAccess());
    }
  }, [visible, fetchData]);


  useEffect(() => {
    const initialPermissions = pendingCoachPermissions.reduce((acc, coach) => {
      acc[coach.coachId] = false; // Initialize each coach's permission to false
      return acc;
    }, {});
    console.log("Initial Permissions:", pendingCoachPermissions);
    console.log("Modal Visibility:", visible);
    setPermissions(initialPermissions);
  }, [pendingCoachPermissions]);

  useEffect(() => {
    const initialCoachAccess = currentCoachAccess.reduce((acc, coach) => {
      acc[coach.coachId] = coach.sharingEnabled !== false; // paused coaches are in disabledCoachList
      return acc;
    }, {});
    setCoachAccessPermissions(initialCoachAccess);
    setCoachesToRemove({});
  }, [currentCoachAccess, visible]);



  const togglePermission = (coachId) => {
    setPermissions((prev) => {
      const newState = {
        ...prev,
        [coachId]: !prev[coachId],
      };
      console.log(
        `Permissions updated for Coach ID: ${coachId}. New state:`,
        newState
      );
      return newState;
    });
  };

  // "Stop" / "Share" on an approved coach. Saved to Firestore right away;
  // the row's color follows Redux once the write succeeds.
  // "Stop" / "Share" on an approved coach: staged until Save Changes.
  const toggleCoachAccess = (coach) => {
    setCoachAccessPermissions((prev) => ({
      ...prev,
      [coach.coachId]: !prev[coach.coachId],
    }));
  };

  // "Delete" on an approved coach: hides the row now, removes the coach on
  // Save Changes. Cancel brings the row back.
  const removeCoach = (coach) => {
    setCoachesToRemove((prev) => ({ ...prev, [coach.coachId]: true }));
  };

  const handleCloseModal = () => {
    console.log("Resetting for next time permissions modal opens");
    setFetchData(true); // Reset for the next time the modal opens
    console.log("Set FetchData to true");
    closeModal(); // Calls the prop function from the parent
  };
    
  const acceptAll = () => {
    const updatedPermissions = Object.keys(permissions).reduce((acc, coachId) => {
      acc[coachId] = true;
      return acc;
    }, {});
    setPermissions(updatedPermissions);
    console.log("All permissions accepted:", updatedPermissions);
    //closeModal();
  };

  const handleSave = async () => {
    const approvedCoaches = pendingCoachPermissions.filter(
      (coach) => permissions[coach.coachId]
    );
    // Staged approved-coach changes, compared with what Firestore has now.
    const coachesToDelete = currentCoachAccess.filter(
      (coach) => coachesToRemove[coach.coachId]
    );
    const sharingChanges = currentCoachAccess.filter(
      (coach) =>
        !coachesToRemove[coach.coachId] &&
        coachAccessPermissions[coach.coachId] !== (coach.sharingEnabled !== false)
    );

    setError("");
    setIsSaving(true);
    try {
      // 1. Accept switched-on pending coaches (links both accounts and marks
      //    the invitation "accepted").
      for (const coach of approvedCoaches) {
        await dispatch(startAcceptCoachInvitation(coach));
      }
      // 2. Stop / Share: updates disabledCoachList and the coach's authorizedAthletes.
      for (const coach of sharingChanges) {
        await dispatch(startSetCoachSharing(coach, coachAccessPermissions[coach.coachId]));
      }
      // 3. Delete: unlinks both accounts and marks the invitation "revoked".
      for (const coach of coachesToDelete) {
        await dispatch(deleteFromCoachAccess(coach));
      }
    } catch (e) {
      console.error("Error saving permissions:", e);
      setError("Couldn't save your changes. Check your connection and try again.");
      return;
    } finally {
      setIsSaving(false);
    }

    setFetchData(false);
    console.log("Setting fetchData to false");
    closeModal();
  };

  
  const renderPendingCoach = ({ item: coach}) => {
    if (!coach || !coach.coachId) {
      console.warn("Invalid coach object:", coach); // Debugging invalid entries
      return null; // Skip rendering if the coach object is invalid
    }

    return (
      <View style={styles.permissionContainer}>
        <Text style={styles.permissionTitle}>
          {coach.firstName} {coach.lastName}
        </Text>
        <Switch
          value={permissions[coach.coachId] || false}
          onValueChange={() => togglePermission(coach.coachId)}
        />
      </View>
    );
  };


  const renderCoachItem = ({ item: coach }) => {
    const backgroundColor = coachAccessPermissions[coach.coachId]
    ? AppColor.primaryContainer
    : AppColor.errorContainer;

    return ( <CoachAccessSwipeAction
      coach={coach}
      isSharing={coachAccessPermissions[coach.coachId] || false}
      onToggle={() => toggleCoachAccess(coach)}
      onDelete={() => removeCoach(coach)}
      backgroundColor={backgroundColor}
    />
    );
  };



  return (
    <Modal
      animationType="slide"
      transparent={false}
      visible={visible}
      onRequestClose={handleCloseModal}
    >
      <View style={styles.modalContent}>
        <Text style={styles.title}>Manage Permissions</Text>
        <View style={styles.permissionContainer}>
          <View style={styles.textContainer}>
            <Text style={styles.permissionTitle}>Health Data Sharing</Text>
            <HelperText type="info">Allow the app to access your health data for personalized insights.</HelperText>
          </View>
          <Switch
            value={healthDataPermission}
            onValueChange={(val) => setHealthDataPermission(val)}
            style={styles.switch}
          />
        </View>

        <View style={styles.permissionContainer}>
          <View style={styles.textContainer}>
            <Text style={styles.permissionTitle}>Coach Data Sharing</Text>
            <HelperText type="info">Allow your coach to track your health and fitness data.</HelperText>
          </View>
          <Switch
            value={coachDataPermission}
            onValueChange={(val) => setCoachDataPermission(val)}
          />
        </View>

        <Text style={styles.subtitle}>Pending Coaches</Text>
        <FlatList
          data={pendingCoachPermissions}
          keyExtractor={(item) => item.coachId}
          renderItem={renderPendingCoach}
        />

        <Text style={styles.subtitle}>Approved Coaches</Text>
        <FlatList
          data={currentCoachAccess.filter((coach) => !coachesToRemove[coach.coachId])}
          keyExtractor={(item) => item.coachId}
          renderItem={renderCoachItem}
        />
        
        {error && <HelperText type="error">{error}</HelperText>}

        <View style={styles.btnContainer}>
          <Button mode="outlined" onPress={handleCloseModal} style={styles.button}>
            Cancel
          </Button>
          <Button
            mode="outlined"
            onPress={acceptAll}
            style={[styles.button, { backgroundColor: AppColor.primary }]}
            labelStyle={styles.whiteText}
          >
            Accept All
          </Button>
          <Button 
            mode="outlined" 
            onPress={handleSave}
            loading={isSaving}
            disabled={isSaving}
            style={[styles.button, { backgroundColor: AppColor.primary }]}
            labelStyle={styles.whiteText}
          >
            Save Changes
          </Button>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalContent: {
    flex: 1,
    backgroundColor: "white",
    padding: 20,
    justifyContent: "center",
    borderRadius: 10,
    elevation: 5,
  },
  title: {
    fontSize: 24,
    fontFamily: AppFonts.chakraBold,
    marginBottom: 20,
    textAlign: "center",
    color: AppColor.primary,
  },
  permissionContainer: {
    width:'100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 10,
  },
  textContainer: {
    flex: 0.9,
    flexDirection: 'column',
    justifyContent: 'center',
  },
  switch: {
    marginLeft: 10,
  },
  subtitle: {
    fontSize: 18,
    fontFamily: AppFonts.chakraBold,
    marginBottom: 10,
    textAlign: "center",
    color: AppColor.secondary,
  },
  permissionTitle: {
    marginLeft: 10,
    fontSize: 18,
    color: AppColor.primary,
  },
  coachContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#ddd",
    borderRadius: 5,
    marginBottom: 10,
  },
  activeCoach: {
    backgroundColor: "#ffcccc", // Red background indicating deletion
  },
  coachName: {
    fontSize: 18,
    color: AppColor.primary,
    flex: 1,
  },
  deleteContainer: {
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#ffcccc", // Light red background for delete action
    height: "100%",
    padding: 20,
  },
  deleteButton: {
    backgroundColor: "#f44336", // Red for delete button
    padding: 10,
    borderRadius: 5,
  },
  deleteText: {
    color: "#fff",
    fontWeight: "bold",
  },
  btnContainer: {
    flexDirection: "row",
    marginTop: 20,
    justifyContent: "space-between",
  },
  button: {
    width: "32%",
  },
  whiteText: {
    color: "#fff", // Makes the text white
    fontSize: 14,
    fontFamily: AppFonts.chakraBold,
    width: "100%",
    textAlign: "center",
  },
});

export default PermissionsModal;
