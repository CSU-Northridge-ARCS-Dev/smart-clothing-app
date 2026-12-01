/**
 * Terms of Use modal as a bottom sheet (smart-clothing-app #79).
 *
 * @file ToSModal.unit.test.js
 */
import React from "react";
import { StyleSheet } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Provider as PaperProvider } from "react-native-paper";
import ToSModal from "../../../src/components/ToSModal/ToSModal.jsx";

jest.mock("react-redux", () => ({ useDispatch: () => jest.fn() }));
jest.mock("react-native-vector-icons/FontAwesome5", () => "Icon");
// Icon fonts aren't available in tests (same mocks as SignUpScreen.test.js).
jest.mock("expo-font", () => ({ loadAsync: jest.fn().mockResolvedValue(true), isLoaded: jest.fn(() => true) }));

const renderSheet = (props = {}) =>
  render(
    <PaperProvider>
      <ToSModal visible toggleModalVisibility={jest.fn()} {...props} />
    </PaperProvider>
  );

describe("ToSModal bottom sheet", () => {
  test("is anchored to the bottom edge with only the top corners rounded", () => {
    renderSheet();
    expect(StyleSheet.flatten(screen.getByTestId("tos-sheet-container").props.style)).toMatchObject({
      flex: 1,
      justifyContent: "flex-end",
    });
    const sheet = StyleSheet.flatten(screen.getByTestId("tos-sheet").props.style);
    expect(sheet).toMatchObject({ width: "100%", borderTopLeftRadius: 20, borderTopRightRadius: 20 });
    expect(sheet.borderRadius).toBeUndefined();
    expect(sheet.maxHeight).toBeGreaterThan(0);
  });

  test("tapping the dimmed area above the sheet closes it", () => {
    const toggleModalVisibility = jest.fn();
    renderSheet({ toggleModalVisibility });
    fireEvent.press(screen.getByTestId("tos-backdrop"));
    expect(toggleModalVisibility).toHaveBeenCalledTimes(1);
  });

  test("closes through closeModal when that is the only handler (Settings)", () => {
    const closeModal = jest.fn();
    renderSheet({ toggleModalVisibility: undefined, closeModal });
    fireEvent.press(screen.getAllByLabelText("Close Terms of Use")[0]);
    expect(closeModal).toHaveBeenCalledTimes(1);
  });

  test("still shows the terms and the I Agree checkbox during sign-up", () => {
    const setIsTermsAccepted = jest.fn();
    renderSheet({ isTermsAccepted: false, setIsTermsAccepted });
    expect(screen.getAllByText(/Terms of Use/).length).toBeGreaterThan(0);
    fireEvent.press(screen.getByRole("checkbox"));
    expect(setIsTermsAccepted).toHaveBeenCalledWith(true);
  });

  test("hides the checkbox when only viewing the terms (Settings)", () => {
    renderSheet();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});
