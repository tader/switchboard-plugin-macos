export default function describe(_ctx, args) {
  if (args.action !== 'describe') throw new Error('Unsupported operation');
  return { name: "Apple Reminders" };
}
