import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { EventCard } from "@/components/cards";
import { EmptyState, QueryBoundary, Screen, Segmented, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useQuery } from "@/lib/query";

/** Expert office hours and study sessions. Free to attend; the meeting link appears once you say you are coming. */
export default function Events() {
  const { group } = useLocalSearchParams<{ group?: string }>();
  const [view, setView] = useState<"all" | "mine">("all");
  const query = useQuery(() => api.community.events({ group: group || undefined, mine: view === "mine" }), [group, view]);
  const action = useAction();

  return (
    <>
      <Stack.Screen options={{ title: "Office hours and sessions" }} />
      <Screen refreshing={query.refreshing} onRefresh={() => void query.refresh()}>
        <Txt muted>Office hours are a free community service hosted by verified specialists. They are for questions and learning together, not for selling.</Txt>
        <Segmented
          options={[
            { value: "all", label: "Upcoming" },
            { value: "mine", label: "I'm attending" },
          ]}
          value={view}
          onChange={setView}
        />
        <QueryBoundary
          query={query}
          isEmpty={(events) => events.length === 0}
          empty={<EmptyState doodle="calendar" title={view === "mine" ? "You are not signed up for anything yet" : "Nothing scheduled right now"} body="New office hours and study sessions appear here as hosts schedule them." />}
        >
          {(events) => (
            <>
              {events.map((event) => (
                <EventCard
                  key={event.id}
                  event={event}
                  busy={action.busy}
                  onToggle={() =>
                    void action.run(() => api.community.rsvp(event.id, !event.going), { alertOnError: true }).then(() => query.reload())
                  }
                />
              ))}
            </>
          )}
        </QueryBoundary>
      </Screen>
    </>
  );
}
