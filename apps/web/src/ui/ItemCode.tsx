/** Keep the printed suffix intact. Only assistive tech needs to announce its purpose. */
export function ItemCode({ value }: { value: string }) {
  return (
    <bdi className="item-code" dir="ltr">
      <span className="ac-visually-hidden">尾号 </span>
      {value}
    </bdi>
  );
}
