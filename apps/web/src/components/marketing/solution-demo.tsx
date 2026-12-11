"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { cx } from "@/lib/format";

/**
 * A self-playing walkthrough of the project board: sign up → post the problem → a verified
 * specialist messages you → you chat. Everything in it is a demo (labelled as such); names are
 * fictional. Visitors can pause, step, or jump to a scene; with reduced motion it does not
 * auto-play and the text appears at once.
 */
const SCENES = [
  { id: "signup", label: "Sign up", caption: "Create a free account in under a minute." },
  { id: "post", label: "Post your problem", caption: "Describe what you need in your own words. No forms to fight with." },
  { id: "notify", label: "Experts reach out", caption: "Verified specialists see your post and message you directly." },
  { id: "chat", label: "Chat and agree", caption: "Talk it through, compare people, and agree scope, price and timing." },
] as const;

const POST_TEXT = "I need a web developer to build a booking website for my fitness studio, with online payments and reminders. Budget around £1,500.";
const CHAT = [
  { from: "them", text: "Hi Jordan! I build booking sites with online payments. When would you like it live?" },
  { from: "me", text: "Ideally in six weeks. Can you share similar work?" },
  { from: "them", text: "Of course. Here are two studio sites I built, and a scope with a fixed quote." },
  { from: "me", text: "Perfect, let's go ahead 🎉" },
] as const;

const SCENE_MS = 6500;
const TICK_MS = 100;
const LAST_TICK = SCENE_MS / TICK_MS - 1;

const MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const subscribeMotion = (onChange: () => void) => {
  const query = window.matchMedia(MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

export function SolutionDemo() {
  const reduced = useSyncExternalStore(subscribeMotion, () => window.matchMedia(MOTION_QUERY).matches, () => false);
  const [{ scene, tick }, setPosition] = useState({ scene: 0, tick: 0 });
  const [paused, setPaused] = useState(false);
  const playing = !paused && !reduced;

  // One clock drives everything: typing, the chat, the progress bar and the next scene.
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(
      () => setPosition((current) => (current.tick >= LAST_TICK ? { scene: (current.scene + 1) % SCENES.length, tick: 0 } : { scene: current.scene, tick: current.tick + 1 })),
      TICK_MS,
    );
    return () => window.clearInterval(timer);
  }, [playing]);

  const finished = reduced || paused;
  const typed = finished ? POST_TEXT.length : Math.min(POST_TEXT.length, tick * 7);
  const chatShown = finished ? CHAT.length : Math.min(CHAT.length, 1 + Math.floor((tick * TICK_MS) / 1300));
  const setScene = (index: number) => setPosition({ scene: index, tick: LAST_TICK });

  const current = SCENES[scene]!;

  return (
    <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div>
        <ol className="space-y-2.5">
          {SCENES.map((item, index) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  setScene(index);
                  setPaused(true);
                }}
                aria-current={index === scene ? "step" : undefined}
                className={cx(
                  "flex w-full items-start gap-3 rounded-xl border p-4 text-left transition-all duration-300",
                  index === scene ? "border-transparent bg-grape text-white shadow-sticker" : "border-ink bg-white hover:-translate-y-0.5",
                )}
              >
                <span className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-lg font-display font-bold", index === scene ? "bg-white text-grape-deep" : "bg-lime")}>{index + 1}</span>
                <span>
                  <span className="block font-bold">{item.label}</span>
                  <span className={cx("block text-sm", index === scene ? "text-white/90" : "text-muted-ink")}>{item.caption}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
        {!reduced ? (
          <button type="button" onClick={() => setPaused((value) => !value)} className="btn btn-secondary btn-sm mt-4">
            {playing ? "Pause demo" : "Play demo"}
          </button>
        ) : null}
      </div>

      {/* The demo window. Decorative to screen readers: the steps on the left carry the same story. */}
      <div aria-hidden className="demo-window" data-tilt>
        <div className="flex items-center gap-1.5 border-b border-line px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-peach" />
          <span className="h-2.5 w-2.5 rounded-full bg-lime" />
          <span className="h-2.5 w-2.5 rounded-full bg-blue" />
          <span className="ml-3 truncate rounded-md bg-lavender px-3 py-1 text-xs font-semibold text-muted-ink">afterclass · {current.label.toLowerCase()}</span>
          <span className="ml-auto rounded-md border border-ink px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-wider">Demo</span>
        </div>

        <div key={current.id} className="demo-scene p-5 sm:p-7">
          {current.id === "signup" ? (
            <div className="mx-auto max-w-sm">
              <p className="font-display text-2xl font-bold">Join AfterClass</p>
              <p className="mt-1 text-sm text-muted-ink">Free. Takes a minute.</p>
              <div className="mt-5 space-y-3">
                <div className="demo-input">Jordan Lee</div>
                <div className="demo-input">jordan@studio.example</div>
                <div className="demo-input">••••••••••••</div>
              </div>
              <div className="demo-press mt-5 rounded-lg bg-grape px-4 py-3 text-center font-bold text-white">Create my account</div>
            </div>
          ) : null}

          {current.id === "post" ? (
            <div>
              <p className="font-display text-xl font-bold">What do you need, Jordan?</p>
              <div className="demo-input mt-4 min-h-[7.5rem] whitespace-pre-wrap text-[0.95rem] leading-relaxed">
                {POST_TEXT.slice(0, typed)}
                <span className="demo-caret" />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {["Website / app", "Data & AI", "Security", "3D & design"].map((chip, index) => (
                  <span key={chip} className={cx("rounded-lg border px-3 py-1.5 text-xs font-bold", index === 0 ? "border-transparent bg-grape text-white" : "border-ink bg-white")}>
                    {chip}
                  </span>
                ))}
              </div>
              <div className={cx("mt-4 inline-block rounded-lg bg-grape px-4 py-2.5 font-bold text-white", typed >= POST_TEXT.length && "demo-press")}>Post to the board</div>
            </div>
          ) : null}

          {current.id === "notify" ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-line bg-white p-4">
                <p className="text-sm font-bold">
                  Jordan <span className="font-normal text-muted-ink">· just now</span>
                </p>
                <p className="mt-1.5 text-sm">{POST_TEXT}</p>
              </div>
              {[
                { name: "Dev Patel", line: "Full-stack developer · verified", delay: "0.6s" },
                { name: "Rhea Kapoor", line: "Web apps & payments · verified", delay: "1.8s" },
                { name: "Tomás Silva", line: "Booking systems · verified", delay: "3s" },
              ].map((person) => (
                <div key={person.name} className="demo-toast flex items-center gap-3 rounded-xl border border-ink bg-lime p-3" style={{ animationDelay: person.delay }}>
                  <span className="grid h-9 w-9 place-items-center rounded-full border border-ink bg-white font-display text-xs font-bold">
                    {person.name
                      .split(" ")
                      .map((part) => part[0])
                      .join("")}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">{person.name} messaged you</span>
                    <span className="block truncate text-xs text-muted-ink">{person.line}</span>
                  </span>
                  <span className="rounded-md bg-grape px-2 py-1 text-xs font-bold text-white">Reply</span>
                </div>
              ))}
            </div>
          ) : null}

          {current.id === "chat" ? (
            <div>
              <div className="flex items-center gap-3 border-b border-line pb-3">
                <span className="grid h-9 w-9 place-items-center rounded-full border border-ink bg-blue font-display text-xs font-bold">DP</span>
                <span>
                  <span className="block text-sm font-bold">Dev Patel</span>
                  <span className="block text-xs text-muted-ink">Verified specialist</span>
                </span>
              </div>
              <ul className="mt-4 space-y-2.5">
                {CHAT.slice(0, chatShown).map((message, index) => (
                  <li key={index} className={cx("demo-bubble max-w-[85%] rounded-2xl px-4 py-2.5 text-sm", message.from === "me" ? "ml-auto bg-grape text-white" : "bg-lavender")}>
                    {message.text}
                  </li>
                ))}
                {chatShown < CHAT.length ? (
                  <li className="demo-typing inline-flex gap-1 rounded-2xl bg-lavender px-4 py-3">
                    <span />
                    <span />
                    <span />
                  </li>
                ) : null}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="h-1 overflow-hidden bg-lavender">
          <div className="h-full bg-grape transition-[width] duration-100 ease-linear" style={{ width: playing ? `${((tick + 1) / (LAST_TICK + 1)) * 100}%` : "100%" }} />
        </div>
      </div>
    </div>
  );
}
