import { create } from 'zustand';

// The AI investigator panel lives once, at the app level, so any page can open it:
// the "Ask AI" button in the top bar, Ctrl/⌘+K, an alert row, an event, a person's profile.

interface AiPanelState {
  open: boolean;
  actor: string | null;    // who the investigation is about (null = choose a person first)
  threadId: string | null; // a past conversation to continue (null = start a new one)
  session: number;         // bumped to start a fresh conversation about the same person
  openAi: (actor?: string | null, threadId?: string | null) => void;
  setActor: (actor: string | null) => void;
  newConversation: () => void;
  closeAi: () => void;
}

export const useAiPanel = create<AiPanelState>(set => ({
  open: false,
  actor: null,
  threadId: null,
  session: 0,
  // Opening without a person keeps the last one chosen, so reopening continues where you were.
  openAi: (actor, threadId) => set(state => ({
    open: true,
    actor: actor === undefined ? state.actor : actor,
    threadId: threadId !== undefined ? threadId : actor === undefined ? state.threadId : null,
  })),
  setActor: actor => set({ actor, threadId: null }),
  newConversation: () => set(state => ({ threadId: null, session: state.session + 1 })),
  closeAi: () => set({ open: false }),
}));
