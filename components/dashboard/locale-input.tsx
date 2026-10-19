/** Every dashboard form posts its locale, so the action answers in the same language. */
export function LocaleInput({ locale }: { locale: string }) {
  return <input type="hidden" name="locale" value={locale} />;
}
