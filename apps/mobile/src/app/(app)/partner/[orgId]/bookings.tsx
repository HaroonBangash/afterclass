import { useLocalSearchParams } from "expo-router";
import { BookingsPanel } from "@/components/panels";

export default function PartnerBookings() {
  const { orgId } = useLocalSearchParams<{ orgId: string }>();
  return <BookingsPanel scope={{ as: "partner", orgId }} />;
}
