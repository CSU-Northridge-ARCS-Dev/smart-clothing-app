import React, { useEffect, useState } from "react";
import { Modal, View, StyleSheet, Text, FlatList } from "react-native";
import { Switch, Button, HelperText } from "react-native-paper";
import { AppColor, AppFonts } from "../../constants/themes";
import { useDispatch, useSelector } from "react-redux";
import { startAcceptCoachInvitation, fetchPendingPermissions } from "../../actions/userActions";
import { coachNotificationPermissionsModalVisible } from "../../actions/appActions";


const NotificationPermissionsModal = (props) => {

  const dispatch = useDispatch();
  const requestedVisible = useSelector((state)=>state.app.coachNotificationPermissionsModalVisible);
  //const currentCoachAccess = useSelector((state) => state.user.coachAccess);
  const pendingCoachPermissions = useSelector((state) => state.user.pendingPermissions);

  const [permissions, setPermissions] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  // Only show the popup when there is actually a coach to respond to.
  // Previously it could open with an empty list (the "blank popup").
  const visible = requestedVisible && pendingCoachPermissions.length > 0;



  // Update permissions state when pending permissions change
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
    if (requestedVisible) {
      dispatch(fetchPendingPermissions());
    }
  }, [requestedVisible]);

  const closeModal = () => {
    setError("");
    dispatch(coachNotificationPermissionsModalVisible(false));
  };

  const togglePermission = (coachId) => {
    setPermissions((prev) => ({
      ...prev,
      [coachId]: !prev[coachId],
    }));
  };

  const acceptAll = () => {
    const updatedPermissions = Object.keys(permissions).reduce((acc, coachId) => {
      acc[coachId] = true;
      return acc;
    }, {});
    setPermissions(updatedPermissions);
  };

  // Accept every switched-on coach. Each accept links both accounts and marks
  // the invitation "accepted" in one batch (see startAcceptCoachInvitation).
  // The modal only closes once the writes have finished.
  const handleSave = async () => {
    const approvedCoaches = pendingCoachPermissions.filter(
      (coach) => permissions[coach.coachId]
    );
    setIsSaving(true);
    setError("");
    try {
      for (const coach of approvedCoaches) {
        await dispatch(startAcceptCoachInvitation(coach));
      }
      closeModal();
    } catch (e) {
      console.error("Error accepting coach invitation:", e);
      setError("Couldn't save your choices. Check your connection and try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const renderPendingCoach = ({ item: coach }) => {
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

  // const renderPendingCoach = ({ item: coach }) => (
  //   <View style={styles.permissionContainer}>
  //     <Text style={styles.permissionTitle}>{coach.firstName} {coach.lastName}</Text>
  //     <Switch
  //       value={permissions[coach.coachId]}
  //       onValueChange={() => togglePermission(coach.coachId)}
  //     />
  //   </View>
  // );

  return (
    <Modal
      animationType="slide"
      transparent={false}
      visible={visible}
      onRequestClose={closeModal}
    >
      <View style={styles.modalContent}>
        <Text style={styles.title}>Permissions Request</Text>
        <Text style={styles.subtitle}>
          Allow these coaches to track your data?
        </Text>
        <FlatList
          data={pendingCoachPermissions}
          keyExtractor={(item) => item.coachId}
          renderItem={renderPendingCoach}
        />
        {error ? <HelperText type="error">{error}</HelperText> : null}
        <View style={styles.btnContainer}>
          <Button 
          mode="outlined" 
          onPress={closeModal}
          disabled={isSaving}
          style={styles.button}
          >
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
  subtitle: {
    fontSize: 18,
    fontFamily: AppFonts.chakraBold,
    marginBottom: 10,
    textAlign: "center",
    color: AppColor.secondary,
  },
  permissionContainer: {
    marginBottom: 20,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  permissionTitle: {
    fontSize: 18,
    color: AppColor.primary,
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

export default NotificationPermissionsModal;
