import type { Season } from './types';

export type SeasonChoice = Exclude<Season, 'all_season'>;

export const SEASON_CHOICES: SeasonChoice[] = ['spring', 'summer', 'fall', 'winter'];

export function isAllSeasonSelected(choices: SeasonChoice[]) {
  const uniqueChoices = new Set(choices);
  return SEASON_CHOICES.every((choice) => uniqueChoices.has(choice));
}

export function seasonToChoices(season: Season | null | undefined): SeasonChoice[] {
  if (!season) {
    return [];
  }

  if (season === 'all_season') {
    return SEASON_CHOICES;
  }

  return [season];
}

export function seasonChoicesToCanonicalSeason(choices: SeasonChoice[]): Season | null {
  const uniqueChoices = Array.from(new Set(choices));

  if (uniqueChoices.length === 0) {
    return null;
  }

  if (uniqueChoices.length === 1) {
    return uniqueChoices[0];
  }

  return 'all_season';
}

export function toggleSeasonChoice(choices: SeasonChoice[], choice: SeasonChoice) {
  return choices.includes(choice)
    ? choices.filter((currentChoice) => currentChoice !== choice)
    : [...choices, choice];
}

export function toggleAllSeasonChoice(choices: SeasonChoice[]) {
  return isAllSeasonSelected(choices) ? [] : SEASON_CHOICES;
}
