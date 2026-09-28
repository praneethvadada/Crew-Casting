import { useQuery } from '@tanstack/react-query';
import { RichText } from '../../forms/RichTextEditor';
import { getFieldType, type FormSnapshot } from '@ccs/shared/form-engine';
import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { AssetThumb, Lightbox } from '../../components/Media';
import { displayValue } from '../../forms/FormWizard';
import { post } from '../../lib/api';
import type { Asset } from '../../lib/upload';

/** Read-only rendering of submitted answers (master profile or role registration) with media. */
export function AnswersView({ form, data }: { form: FormSnapshot; data: Record<string, unknown> }) {
  const [preview, setPreview] = useState<Asset | null>(null);
  const ids = form.steps.flatMap((s) => s.sections.flatMap((sec) => sec.fields)).filter((f) => getFieldType(f.type)?.media).flatMap((f) => (Array.isArray(data[f.key]) ? (data[f.key] as string[]) : []));
  const assets = useQuery({ queryKey: ['a-assets', ids.join(',')], enabled: ids.length > 0, queryFn: () => post<{ items: Asset[] }>('/media/assets/batch', { ids }) });
  const byId = new Map((assets.data?.items ?? []).map((a) => [a.id, a]));
  return (
    <div className="stack gap-16">
      {form.steps.map((s) => {
        const fields = s.sections.flatMap((sec) => sec.fields).filter((f) => !getFieldType(f.type)?.display);
        return (
          <div className="review-card" key={s.key}>
            <header><span className="title" style={{ fontSize: 24 }}>{s.title}</span></header>
            <dl>
              {fields.map((f) => {
                const v = data[f.key];
                const media = getFieldType(f.type)?.media && Array.isArray(v) ? (v as string[]) : null;
                return (
                  <div key={f.key} style={{ display: 'contents' }}>
                    <dt>{f.label}{f.visibility !== 'public' && <span className="visibility-hint" style={{ marginLeft: 8 }}><Icon name="lock" size={12} />{f.visibility}</span>}</dt>
                    <dd>
                      {media?.length ? (
                        <div className="review-thumbs">
                          {media.map((id) => {
                            const a = byId.get(id);
                            return <button type="button" className="t" key={id} onClick={() => a && a.status === 'ready' && setPreview(a)} style={{ border: 0, cursor: 'zoom-in' }}>{a ? (a.category === 'image' || a.category === 'video' ? <AssetThumb asset={a} /> : a.classification === 'restricted' ? <Icon name="lock" /> : a.extension.toUpperCase()) : '…'}</button>;
                          })}
                        </div>
                      ) : f.type === 'rich_text' ? <RichText value={v} /> : displayValue(f, v) || <span className="muted">—</span>}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        );
      })}
      <Lightbox asset={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
