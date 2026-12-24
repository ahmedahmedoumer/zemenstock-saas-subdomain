import { create } from "zustand";

type ActorState = {
  /** Signs the copies kept on this phone. The server works out the real one from the login. */
  actorId: string | null;
  setActorId: (id: string | null) => void;
};

export const useActor = create<ActorState>((set) => ({
  actorId: null,
  setActorId: (actorId) => set({ actorId }),
}));
