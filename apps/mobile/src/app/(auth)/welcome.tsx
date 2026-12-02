import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { Button, Doodle, Screen, Stack, Txt } from "@/components/ui";
import { colors, radius, space } from "@/theme";

export default function Welcome() {
  return (
    <Screen edges={["top", "bottom", "left", "right"]} contentStyle={styles.content}>
      <Txt variant="title" color={colors.grape} accessibilityRole="header">
        afterclass<Txt variant="title" color={colors.peach}>.</Txt>
      </Txt>

      <View style={styles.collage} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[styles.sticker, styles.stickerLime]}>
          <Txt variant="smallStrong">You&apos;ve got this</Txt>
        </View>
        <Doodle name="together" size={168} />
        <View style={[styles.sticker, styles.stickerBlue]}>
          <Txt variant="smallStrong">Better together</Txt>
        </View>
      </View>

      <Stack gap={3}>
        <Txt variant="display">University is hard. Doing it alone shouldn&apos;t be your only option.</Txt>
        <Txt muted>Find your people, connect with verified experts, learn new skills and make the most of student life.</Txt>
      </Stack>

      <Stack gap={3}>
        <Button label="Create your account" onPress={() => router.push("/register")} sticker />
        <Button label="I already have an account" variant="secondary" onPress={() => router.push("/sign-in")} />
        <Txt variant="small" muted center>
          Joining is free. Paid learning support is always optional, and AfterClass never completes assessed work for you.
        </Txt>
      </Stack>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: space[8], gap: space[8], flexGrow: 1 },
  collage: { alignItems: "center", justifyContent: "center", height: 200 },
  sticker: { position: "absolute", paddingHorizontal: space[3], paddingVertical: space[2], borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.ink, zIndex: 1 },
  stickerLime: { backgroundColor: colors.lime, left: 8, top: 10, transform: [{ rotate: "-7deg" }] },
  stickerBlue: { backgroundColor: colors.blue, right: 8, bottom: 6, transform: [{ rotate: "6deg" }] },
});
