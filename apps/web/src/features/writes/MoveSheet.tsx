import { TreeSelect } from 'antd';
import { Field } from '../../ui/primitives';
import type { LocationOption, WriteFieldsProps } from './types';
import styles from './WriteSheet.module.css';

export function MoveSheet({
  values,
  onChange,
  locations,
  error,
  catalog,
}: WriteFieldsProps & {
  locations: LocationOption[];
  error?: string;
  catalog?: boolean;
}) {
  return (
    <div className={styles.fields}>
      <Field
        label="移至"
        required
        className={styles.plainLabel}
        error={values.destinationChosen === 'true' ? error : undefined}
      >
        <TreeSelect
          autoFocus
          showSearch
          treeNodeFilterProp="title"
          treeDefaultExpandAll
          treeDataSimpleMode
          placeholder={catalog ? '选择分类' : '选择位置'}
          value={values.destinationChosen === 'true' ? values.parent : undefined}
          treeData={[
            { id: '', pId: null, value: '', title: catalog ? '顶层目录' : '未指定位置' },
            ...locations,
          ]}
          onChange={(value) => {
            onChange('parent', value);
            onChange('destinationChosen', 'true');
          }}
        />
      </Field>
    </div>
  );
}
