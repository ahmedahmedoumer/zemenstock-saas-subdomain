import { Suspense } from "react";
import { LoadingMessage } from "@/components/loading-message";
import { PeopleView } from "@/components/people-view";

export default function PeoplePage() {
  return (
    <Suspense fallback={<LoadingMessage />}>
      <PeopleView />
    </Suspense>
  );
}
