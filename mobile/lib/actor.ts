import { create } from "zustand";
import { setRequestActor } from "@/lib/api";

type ActorState = {
  actorId: string | null;
  setActorId: (id: string | null) => void;
};

export const useActor = create<ActorState>((set) => ({
  actorId: null,
  setActorId: (actorId) => {
    setRequestActor(actorId);
    set({ actorId });
  },
}));
