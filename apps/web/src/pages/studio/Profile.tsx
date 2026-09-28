import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { Icon } from '../../components/Icon';
import { PageLoading, useToast } from '../../components/ui';
import { FormWizard } from '../../forms/FormWizard';
import { post, put } from '../../lib/api';
import { useDocumentTitle } from '../../lib/hooks';
import { useProfile } from '../../lib/queries';

export default function Profile() {
  useDocumentTitle('My Master Profile');
  const { data, isLoading } = useProfile();
  const qc = useQueryClient();
  const toast = useToast();
  const nav = useNavigate();
  if (isLoading || !data) return <PageLoading />;
  if (!data.form) return <div className="container" style={{ padding: 80 }}><div className="callout">The profile form is being prepared by our team. Please check back shortly.</div></div>;
  const alreadyComplete = !!data.profile.completedAt;
  return (
    <div className="container" style={{ paddingTop: 44 }}>
      <FormWizard
        form={data.form}
        initialData={data.profile.data}
        upload={{ context: 'profile' }}
        completion={data.profile.completion}
        railEyebrow="Master Profile"
        railTitle={<span>Your casting identity</span>}
        onSave={async (d, stepKey) => {
          const r = await put<{ profile: any; errors: Record<string, string> }>('/accounts/me/profile', { data: d, stepKey });
          qc.setQueryData(['profile'], (old: any) => (old ? { ...old, profile: r.profile } : old));
          return r;
        }}
        onExit={() => { toast('Your progress is saved. Continue whenever you’re ready.'); nav('/studio'); }}
        onSubmit={async () => {
          await post('/accounts/me/profile/submit');
          await qc.invalidateQueries({ queryKey: ['profile'] });
          if (alreadyComplete) { toast('Your Master Profile has been updated.'); nav('/studio'); }
          else nav('/studio/profile/complete');
        }}
        submitLabel={alreadyComplete ? 'Save my profile' : 'Complete my Master Profile'}
        reviewTitle="Review your Master Profile"
        reviewIntro={<p className="lede row gap-8" style={{ alignItems: 'flex-start' }}><Icon name="lock" size={20} /> Items marked private or restricted are never shown to casting professionals.</p>}
      />
    </div>
  );
}
