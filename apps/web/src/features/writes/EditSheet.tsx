import { Input } from 'antd';
import { Field } from '../../ui/primitives';
import { CalendarInput } from '../../ui/inputs';
import type { WriteFieldsProps } from './types';
import styles from './WriteSheet.module.css';

export function EditSheet({
  values,
  onChange,
  productName,
  specification,
}: WriteFieldsProps & {
  productName: string;
  specification: string;
}) {
  return (
    <div className={styles.fields}>
      <Field label="名称">
        <Input
          autoFocus
          maxLength={500}
          value={values.name}
          placeholder={productName}
          onChange={(e) => onChange('name', e.target.value)}
        />
      </Field>
      <Field label="购入日期">
        <CalendarInput value={values.acquired_on} onChange={(v) => onChange('acquired_on', v)} />
      </Field>
      <Field label="备注">
        <Input.TextArea
          rows={4}
          maxLength={100000}
          value={values.body}
          onChange={(e) => onChange('body', e.target.value)}
        />
      </Field>
      <details className={styles.details}>
        <summary>同款资料</summary>
        <p>
          {[
            productName,
            ...specification.split(' · ').filter((part) => part && !productName.includes(part)),
          ].join(' · ')}
        </p>
      </details>
    </div>
  );
}
