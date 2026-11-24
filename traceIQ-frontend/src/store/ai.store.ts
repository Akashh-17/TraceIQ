import { create } from 'zustand';

// The AI investigator panel lives once, at the app level, so any page can open it:
// the "Ask AI" button in the top bar, Ctrl/⌘+K, an alert row, an event, a person's profile.

interface AiPanelState {
  open: boolean;
  actor: string | null; // who the investigation is about (null = choose a person first)
  openAi: (actor?: string | null) => void;
  setActor: (actor: string | null) => void;
  closeAi: () => void;
}

export const useAiPanel = create<AiPanelState>(set => ({
  open: false,
  actor: null,
  // Opening without a person keeps the last one chosen, so reopening continues where you were.
  openAi: actor => set(state => ({ open: true, actor: actor === undefined ? state.actor : actor })),
  setActor: actor => set({ actor }),
  closeAi: () => set({ open: false }),
}));
