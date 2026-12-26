/** Names people can tell apart, for records that may share a name. The id decides, the name is only a label. */
export function labels(items: { id: string; name: string }[]): Map<string, string> {
  const count = new Map<string, number>();
  for (const i of items) count.set(i.name, (count.get(i.name) ?? 0) + 1);
  return new Map(
    items.map(i => [count.get(i.name)! > 1 ? `${i.name} (${i.id.split('/').pop()!.slice(0, 6)})` : i.name, i.id]),
  );
}
