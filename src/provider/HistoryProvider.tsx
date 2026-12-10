import type { JSX } from "@solidjs/web";
import {
  type Accessor,
  createContext,
  createMemo,
  createSignal,
  useContext,
} from "solid-js";
import { useIndexedDB } from "../hooks/utils/useIndexedDB";
import {
  addSession,
  type Session,
  sanitizeSession,
} from "../utils/sessionHistory";

interface HistoryContextType {
  sessions: Accessor<Session[]>;
  add: (session: Session) => void;
  clear: () => void;
}

const STORAGE_KEY = "sessionHistory";

const HistoryContext = createContext<HistoryContextType>();

/** Recorded heater sessions of all devices, kept in IndexedDB */
export const HistoryProvider = (props: { children: JSX.Element }) => {
  const [stored, setSessions] = useIndexedDB<Session[]>(STORAGE_KEY, []);
  const sessions = createMemo(() => stored().map(sanitizeSession));
  return (
    <HistoryContext
      value={{
        sessions,
        add: (session) => setSessions((prev) => addSession(prev, session)),
        clear: () => setSessions([]),
      }}
    >
      {props.children}
    </HistoryContext>
  );
};

/** Never mixes simulated history (or a demo clear) with the user's data. */
export const DemoHistoryProvider = (props: { children: JSX.Element }) => {
  const [sessions, setSessions] = createSignal<Session[]>([
    {
      id: "demo-sample",
      device: "Crafty+",
      startedAt: Date.now() - 3_600_000,
      durationSeconds: 75,
      maxTarget: 185,
      peakTemp: 185,
      heatUpSeconds: 10,
      pumpCycles: 0,
      samples: [
        [0, 23],
        [5, 110],
        [10, 185],
        [75, 185],
      ],
    },
  ]);
  return (
    <HistoryContext
      value={{
        sessions,
        add: (session) =>
          setSessions((previous) => addSession(previous, session)),
        clear: () => setSessions([]),
      }}
    >
      {props.children}
    </HistoryContext>
  );
};

export const useHistory = () => {
  const context = useContext(HistoryContext);
  if (!context)
    throw new Error("useHistory must be used within HistoryProvider");
  return context;
};
