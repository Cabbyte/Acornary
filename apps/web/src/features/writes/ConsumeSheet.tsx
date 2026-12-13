import { Input, Select } from 'antd';
import { useId } from 'react';
import { label } from '../../lib/presentation';
import { Field } from '../../ui/primitives';
import type { WriteFieldsProps } from './types';
import styles from './WriteSheet.module.css';

/** Fields only: the shared write controller owns the persisted attempt and recovery. */
export function ConsumeSheet({
  values,
  onChange,
  unit,
  error,
  preview,
  zero,
}: WriteFieldsProps & {
  unit?: string;
  error?: string;
  preview?: string;
  zero?: boolean;
}) {
  const unitId = useId();
  return (
    <div className={styles.fields}>
      <Field
        label="消耗量"
        required
        className={styles.plainLabel}
        error={values.amount || !unit ? error : undefined}
      >
        <Input
          autoFocus
          inputMode="decimal"
          suffix={
            unit && (
              <span id={unitId} className={styles.unit}>
                {label(unit)}
              </span>
            )
          }
          aria-describedby={unit ? unitId : undefined}
          maxLength={100}
          pattern="(0|[1-9][0-9]*)(\.[0-9]+)?"
          value={values.amount}
          onChange={(e) => onChange('amount', e.target.value)}
        />
      </Field>
      <Field label="数量依据">
        <Select
          value={values.accuracy}
          onChange={(value) => onChange('accuracy', value)}
          options={[
            { value: '', label: '未记录' },
            { value: 'ESTIMATED', label: '估计值' },
            { value: 'MEASURED', label: '实测值' },
          ]}
        />
      </Field>
      <div role="status" className={styles.status}>
        {zero ? (
          <p className={styles.finishNotice}>将移出在库清单</p>
        ) : (
          preview && (
            <div className={styles.preview}>
              <span>预计剩余</span>
              <strong>{preview}</strong>
            </div>
          )
        )}
      </div>
    </div>
  );
}
