import { redirect } from "next/navigation";
import { demoSignIn } from "../../lib/server";
import Pilot from "./Pilot";

export default function PilotPage() {
  if (!demoSignIn()) redirect("/");
  return <Pilot />;
}
