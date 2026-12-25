import { MessagePage } from "./_components/message-page";

// Shown, with status 403, when a page calls forbidden().
export default function Forbidden() {
  return (
    <MessagePage
      label="403"
      title="You don’t have access to this page"
      action={{ href: "/", text: "Back to home" }}
    >
      Your account is signed in, but it doesn’t have the role this page needs.
    </MessagePage>
  );
}
