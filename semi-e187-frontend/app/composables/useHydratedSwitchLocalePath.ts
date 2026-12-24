import {
  getHydrationSafeLanguagePath,
  type PublicLocale,
} from '~/utils/accessibility';

export function useHydratedSwitchLocalePath() {
  const switchLocalePath = useSwitchLocalePath();
  const hydrated = ref(false);
  onMounted(() => {
    hydrated.value = true;
  });
  return (locale: PublicLocale) =>
    getHydrationSafeLanguagePath(switchLocalePath(locale), hydrated.value);
}
