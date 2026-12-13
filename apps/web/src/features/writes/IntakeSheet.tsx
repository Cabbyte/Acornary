import { Input, Select, TreeSelect } from 'antd';
import { useState } from 'react';
import { Button, Field } from '../../ui/primitives';
import { CalendarInput, DecimalInput } from '../../ui/inputs';
import { label } from '../../lib/presentation';
import type { WriteFieldsProps, LocationOption } from './types';
import { intakeDateLabel, validIntakeCount } from './intake-entry';
import styles from './WriteSheet.module.css';

const createOption = { value: '__new__', label: '创建新商品', details: '', searchText: '' };

export function IntakeSheet({
  values,
  onChange: set,
  productOptions,
  categories,
  locations,
  capabilities,
}: WriteFieldsProps & {
  productOptions: Array<{ value: string; label: string; details: string; searchText: string }>;
  categories: Array<{ id: string; name: string }>;
  locations: LocationOption[];
  capabilities: { opening: boolean; expiry: boolean; contents: boolean };
}) {
  const creating = values.newProduct === 'true';
  const [changing, setChanging] = useState(false);
  const newCategory = values.newCategory === 'true';
  const selected = !creating && productOptions.find((option) => option.value === values.sku);
  const extraFields = [
    capabilities.expiry && '日期',
    capabilities.opening && '开封',
    capabilities.contents && '余量',
  ].filter(Boolean);
  const extras = extraFields.join('、').replace(/、([^、]+)$/, '与$1');
  const filled = !!(values.opening || values.expiry || values.expiry_kind || values.quantity);
  return (
    <div className={styles.fields}>
      {selected && !changing ? (
        <div className={styles.product}>
          <div>
            <strong>{selected.label}</strong>
            {productOptions.some(
              (option) => option.label === selected.label && option !== selected,
            ) &&
              selected.details && <p>{selected.details}</p>}
          </div>
          <Button variant="quiet" onClick={() => setChanging(true)}>
            更换
          </Button>
        </div>
      ) : !creating ? (
        <Field label="选择商品" required className={styles.plainLabel}>
          <Select
            autoFocus
            defaultOpen={changing}
            onOpenChange={(open) => {
              if (!open) setChanging(false);
            }}
            showSearch={{
              // A typed search should choose the matching SKU first on Enter.
              filterSort: (a, b, { searchValue }) =>
                searchValue.trim()
                  ? Number(a.value === createOption.value) - Number(b.value === createOption.value)
                  : 0,
              filterOption: (input, option) =>
                option?.value === createOption.value ||
                (option?.searchText ?? '').includes(
                  input.normalize('NFKC').trim().toLocaleLowerCase(),
                ),
            }}
            placeholder="搜索名称、品牌、规格或条码"
            optionRender={(option) => (
              <div className="ac-product-option">
                <span
                  className={option.value === createOption.value ? styles.newProduct : undefined}
                >
                  {option.label}
                </span>
                {option.data.details && <small>{option.data.details}</small>}
              </div>
            )}
            value={selected ? selected.value : undefined}
            onChange={(value: string) => {
              setChanging(false);
              if (value === createOption.value) set('newProduct', 'true');
              else set('sku', value);
            }}
            options={[createOption, ...productOptions]}
          />
        </Field>
      ) : (
        <>
          {productOptions.length > 0 && (
            <Button
              variant="quiet"
              className={styles.switch}
              onClick={() => set('newProduct', 'false')}
            >
              改用已有商品
            </Button>
          )}
          <Field label="商品名称" required className={styles.plainLabel}>
            <Input
              autoFocus
              maxLength={500}
              placeholder="原味酸奶 500 mL"
              value={values.productName ?? ''}
              onChange={(e) => set('productName', e.target.value)}
            />
          </Field>
          {newCategory ? (
            <Field label="新建顶层分类" required className={styles.plainLabel}>
              <Input
                maxLength={500}
                placeholder="乳制品"
                value={values.categoryName ?? ''}
                onChange={(e) => set('categoryName', e.target.value)}
              />
            </Field>
          ) : (
            <Field label="商品分类" required className={styles.plainLabel}>
              <Select
                showSearch={{ optionFilterProp: 'label' }}
                placeholder="选择已有分类"
                value={values.productParent || undefined}
                onChange={(v) => set('productParent', v)}
                options={categories.map((c) => ({ value: c.id, label: c.name }))}
              />
            </Field>
          )}
          {(!newCategory || categories.length > 0) && (
            <Button
              variant="quiet"
              className={styles.switch}
              onClick={() => set('newCategory', newCategory ? 'false' : 'true')}
            >
              {newCategory ? '改用已有分类' : '新建顶层分类'}
            </Button>
          )}
          <Field label="归类理由" required className={styles.plainLabel}>
            <Input
              maxLength={500}
              value={values.classificationReason ?? ''}
              onChange={(e) => set('classificationReason', e.target.value)}
              placeholder="由牛奶发酵制成"
            />
          </Field>
        </>
      )}
      <Field
        label="件数"
        required
        className={styles.plainLabel}
        error={
          values.count && !validIntakeCount(values.count) ? '请输入 1 至 100 的整数' : undefined
        }
      >
        <DecimalInput
          key={selected && !changing ? selected.value : 'count'}
          autoFocus={!!selected && !changing}
          inputMode="numeric"
          min="1"
          max="100"
          step="1"
          value={values.count}
          onChange={(value) => set('count', value)}
        />
      </Field>
      <Field label="位置">
        <TreeSelect
          showSearch
          treeNodeFilterProp="title"
          treeDefaultExpandAll
          treeDataSimpleMode
          value={values.parent}
          onChange={(value) => set('parent', value ?? '')}
          treeData={[{ id: '', pId: null, value: '', title: '未指定位置' }, ...locations]}
        />
      </Field>
      {extras && (
        <details className={styles.details} open={filled || undefined}>
          <summary>
            {extras}
            {filled && Number(values.count) > 1 && <span>每件相同</span>}
          </summary>
          <div className={styles.fields}>
            {capabilities.expiry && (
              <>
                <Field label="日期类型">
                  <Select
                    value={values.expiry_kind ?? ''}
                    onChange={(v) => set('expiry_kind', v)}
                    options={[
                      { value: '', label: '未记录类型' },
                      { value: 'ESTIMATED', label: '计划吃完' },
                      { value: 'USE_BY', label: '使用期限' },
                      { value: 'BEST_BEFORE', label: '最佳食用期' },
                    ]}
                  />
                </Field>
                <Field label={values.expiry_kind ? intakeDateLabel(values.expiry_kind) : '日期'}>
                  <CalendarInput value={values.expiry} onChange={(value) => set('expiry', value)} />
                </Field>
              </>
            )}
            {capabilities.opening && (
              <Field label="开封状态">
                <Select
                  value={values.opening}
                  onChange={(e) => set('opening', e)}
                  options={[
                    { value: '', label: '未记录' },
                    { value: 'SEALED', label: '未开封' },
                    { value: 'OPENED', label: '已开封' },
                  ]}
                />
              </Field>
            )}
            {capabilities.contents && (
              <div className={styles.measurement}>
                <Field label="每件剩余量">
                  <DecimalInput
                    value={values.quantity}
                    onChange={(v) => set('quantity', v)}
                    placeholder="未记录"
                  />
                </Field>
                <Field label="每件剩余量单位" className={styles.unitField}>
                  <Select
                    value={values.unit}
                    onChange={(v) => set('unit', v)}
                    options={['mL', 'g', 'count', 'percent'].map((value) => ({
                      value,
                      label: label(value),
                    }))}
                  />
                </Field>
              </div>
            )}
            {capabilities.contents && values.quantity && (
              <Field label="数量依据">
                <Select
                  value={values.accuracy}
                  onChange={(v) => set('accuracy', v)}
                  options={[
                    { value: '', label: '未记录' },
                    { value: 'ESTIMATED', label: '估计值' },
                    { value: 'MEASURED', label: '实测值' },
                  ]}
                />
              </Field>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
