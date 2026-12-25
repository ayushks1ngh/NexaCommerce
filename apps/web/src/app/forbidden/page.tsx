import { forbidden } from "next/navigation";

// Where the proxy sends people without the needed role. Because this is known
// while building, the finished page carries status 403 (a check made during a
// request would be too late to set it).
export default function ForbiddenPage() {
  forbidden();
}
