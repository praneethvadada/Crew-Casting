import { Inbox } from '../studio/Messages';
import { AdminPage } from './kit';

export default function Messages() {
  return (
    <AdminPage title="Messages" intro="Conversations with talent. To start a new conversation, open a talent profile from Talent search.">
      <Inbox base="/admin/messages" apiBase="/hiring/admin/threads" staff />
    </AdminPage>
  );
}
