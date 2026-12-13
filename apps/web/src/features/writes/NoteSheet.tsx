import { Input } from 'antd';
import { Field } from '../../ui/primitives';
import type { WriteFieldsProps } from './types';
import styles from './WriteSheet.module.css';

export function NoteSheet({ values, onChange }: WriteFieldsProps) {
  return (
    <div className={styles.fields}>
      <Field label="标题">
        <Input
          maxLength={500}
          value={values.title}
          onChange={(e) => onChange('title', e.target.value)}
        />
      </Field>
      <Field label="内容" required>
        <Input.TextArea
          autoFocus
          rows={8}
          maxLength={100000}
          value={values.body}
          onChange={(e) => onChange('body', e.target.value)}
        />
      </Field>
    </div>
  );
}
