import { Stack } from "expo-router";
import { BookingsPanel } from "@/components/panels";

export default function StudentBookings() {
  return (
    <>
      <Stack.Screen options={{ title: "Bookings" }} />
      <BookingsPanel scope={{ as: "student" }} />
    </>
  );
}
