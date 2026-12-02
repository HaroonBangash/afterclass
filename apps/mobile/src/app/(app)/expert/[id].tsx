import { WEEKDAYS, minutesToClock } from "@afterclass/core";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useReport } from "@/components/shared";
import { Avatar, Banner, Button, Card, Icon, QueryBoundary, Row, Screen, SectionTitle, StatusPill, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ago, money } from "@/lib/format";
import { useAction, useQuery } from "@/lib/query";
import { colors } from "@/theme";

export default function ExpertProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { workspace, me } = useAuth();
  const profile = useQuery(() => api.catalog.talent(id), [id]);
  const saved = useQuery(() => api.savedTalent.list(), []);
  const action = useAction();
  const report = useReport();
  const [preferredAdded, setPreferredAdded] = useState(false);
  const isSaved = saved.data?.some((t) => t.account_id === id) ?? false;
  const isMe = me?.session.accountId === id;
  const orgId = workspace?.kind === "partner" ? workspace.orgId : undefined;

  const toggleSave = async () => {
    await action.run(() => (isSaved ? api.savedTalent.remove(id) : api.savedTalent.save(id)), { alertOnError: true });
    await saved.reload();
  };

  return (
    <>
      <Stack.Screen options={{ title: "Expert" }} />
      <QueryBoundary query={profile} loadingLabel="Loading profile…">
        {(expert) => (
          <Screen
            refreshing={profile.refreshing}
            onRefresh={() => void profile.refresh()}
            footer={
              isMe ? undefined : (
                <Button
                  label={`Request a session with ${expert.display_name.split(" ")[0]}`}
                  onPress={() => router.push({ pathname: "/requests/new", params: { talentId: expert.account_id, talentName: expert.display_name, ...(orgId ? { orgId } : {}) } })}
                  sticker
                />
              )
            }
          >
            <Card>
              <Row gap={3} style={{ alignItems: "flex-start" }}>
                <Avatar name={expert.display_name} hue={expert.avatar_hue} size={64} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Txt variant="title" accessibilityRole="header">
                    {expert.display_name}
                  </Txt>
                  <Row gap={1}>
                    <Icon name="check-circle" size={16} color={colors.grape} />
                    <Txt variant="smallStrong" color={colors.grapeDeep}>
                      Verified by AfterClass
                    </Txt>
                  </Row>
                  <Txt muted>{expert.headline}</Txt>
                </View>
              </Row>
              <Row gap={2} wrap>
                <StatusPill label={`${money(expert.hourly_rate_minor, expert.currency)} / hour`} tone="neutral" />
                {expert.rating_count > 0 ? (
                  <StatusPill label={`${expert.rating_avg?.toFixed(1)} from ${expert.rating_count} review${expert.rating_count === 1 ? "" : "s"}`} tone="positive" />
                ) : (
                  <StatusPill label="New specialist — no reviews yet" tone="info" />
                )}
                {expert.completed_bookings > 0 ? <StatusPill label={`${expert.completed_bookings} completed session${expert.completed_bookings === 1 ? "" : "s"}`} tone="neutral" /> : null}
              </Row>
              {!isMe ? (
                <Row gap={2} wrap>
                  <Button label={isSaved ? "Saved" : "Save"} icon="bookmark" variant="secondary" compact loading={action.busy} onPress={() => void toggleSave()} />
                  {orgId ? (
                    <Button
                      label={preferredAdded ? "In preferred network" : "Add to preferred network"}
                      icon="star"
                      variant="secondary"
                      compact
                      disabled={preferredAdded}
                      onPress={() =>
                        void action
                          .run(() => api.organisations.addPreferredTalent(orgId, id), { alertOnError: true })
                          .then((ok) => {
                            if (ok) setPreferredAdded(true);
                          })
                      }
                    />
                  ) : null}
                </Row>
              ) : null}
            </Card>

            <SectionTitle title="Verified skills" />
            <Row gap={2} wrap>
              {expert.skills.map((skill) => (
                <StatusPill key={skill} label={skill} tone="positive" />
              ))}
            </Row>

            <SectionTitle title="About" />
            <Txt>{expert.bio}</Txt>
            <SectionTitle title="Qualifications" />
            <Txt>{expert.qualifications}</Txt>
            <SectionTitle title="Teaching experience" />
            <Txt>{expert.teaching_experience}</Txt>
            <Txt variant="small" muted>
              Languages: {expert.languages.join(", ")} · Time zone: {expert.timezone}
            </Txt>

            {expert.portfolio.length > 0 ? (
              <>
                <SectionTitle title="Background" />
                {expert.portfolio.map((item) => (
                  <Card key={item.id}>
                    <Row gap={2}>
                      <Txt variant="bodyStrong" style={{ flex: 1 }}>
                        {item.title}
                      </Txt>
                      {item.verified ? <StatusPill label="Verified" tone="positive" /> : null}
                    </Row>
                    <Txt variant="small" muted>
                      {[item.organisation, item.start_year ? `${item.start_year}${item.end_year ? `–${item.end_year}` : "–present"}` : null].filter(Boolean).join(" · ")}
                    </Txt>
                    {item.description ? <Txt variant="small">{item.description}</Txt> : null}
                  </Card>
                ))}
              </>
            ) : null}

            <SectionTitle title="Usual availability" />
            {expert.availability.length === 0 ? (
              <Txt variant="small" muted>
                No regular hours published. Suggest times in your request.
              </Txt>
            ) : (
              <Card>
                {expert.availability.map((slot, index) => (
                  <Txt key={index} variant="small">
                    {WEEKDAYS[slot.weekday]} · {minutesToClock(slot.start_minute)}–{minutesToClock(slot.end_minute)} ({expert.timezone})
                  </Txt>
                ))}
              </Card>
            )}

            <SectionTitle title="Reviews" />
            {expert.reviews.length === 0 ? (
              <Banner tone="info" title="No reviews yet">
                Reviews only come from people who completed a paid session with this specialist, so a new profile starts empty.
              </Banner>
            ) : (
              expert.reviews.map((review) => (
                <Card key={review.id}>
                  <Row gap={1}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Icon key={star} name="star" size={14} color={star <= review.rating ? colors.grape : colors.line} />
                    ))}
                    <Txt variant="caption" style={{ marginLeft: 6 }}>
                      {review.author.toUpperCase()} · {ago(review.created_at).toUpperCase()}
                    </Txt>
                  </Row>
                  {review.body ? <Txt variant="small">{review.body}</Txt> : null}
                </Card>
              ))
            )}

            {expert.listings.length > 0 ? (
              <>
                <SectionTitle title="Services" />
                {expert.listings.map((listing) => (
                  <Card
                    key={listing.id}
                    onPress={() => router.push({ pathname: "/requests/new", params: { listingId: listing.id, talentId: expert.account_id, talentName: expert.display_name, subject: listing.subject_slug, title: listing.title, ...(orgId ? { orgId } : {}) } })}
                    accessibilityLabel={`Request ${listing.title}`}
                  >
                    <Txt variant="bodyStrong">{listing.title}</Txt>
                    <Txt variant="small" muted numberOfLines={3}>
                      {listing.outcomes}
                    </Txt>
                    <Txt variant="smallStrong">
                      {money(listing.price_minor, listing.currency)} · {listing.session_minutes} min
                    </Txt>
                  </Card>
                ))}
              </>
            ) : null}

            {!isMe ? <Button label="Report this profile" variant="ghost" icon="flag" onPress={() => report.open("profile", id)} /> : null}
            {report.element}
          </Screen>
        )}
      </QueryBoundary>
    </>
  );
}
