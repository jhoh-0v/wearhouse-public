import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ScreenScrollView } from '../src/components/screen';
import {
  ActionButton,
  BackButton,
  EmptyState,
  ErrorBanner,
  InfoBanner,
  getPressedStyle,
} from '../src/components/ui';
import { createOutfit, resolveBackendMediaUrl } from '../src/services/api';
import { getApiErrorMessage } from '../src/services/error-messages';
import { getVirtualTryOnResultSnapshot } from '../src/state/generated-result-store';
import { useSession } from '../src/state/session-context';
import { colors, fontStyles, radius, shadows, spacing } from '../src/theme/tokens';

export default function VirtualFittingResultScreen() {
  const router = useRouter();
  const { accessToken } = useSession();
  const [snapshot] = useState(() => getVirtualTryOnResultSnapshot());
  const [outfitName, setOutfitName] = useState('Virtual fitting outfit');
  const [savedOutfitId, setSavedOutfitId] = useState<string | null>(null);
  const [savingOutfit, setSavingOutfit] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const navigateToOutfits = useCallback(() => {
    router.replace('/outfits');
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        navigateToOutfits();
        return true;
      });

      return () => {
        subscription.remove();
      };
    }, [navigateToOutfits])
  );

  if (!snapshot) {
    return (
      <ScreenScrollView>
        <BackButton style={styles.backButton} onPress={navigateToOutfits} />
        <EmptyState
          title="No virtual fitting result"
          subtitle="Create a preview again to view the result."
          icon="scan-outline"
          actionLabel="Go to virtual fitting"
          onAction={() => router.replace('/virtual-fitting')}
        />
      </ScreenScrollView>
    );
  }

  const { previewAsset, clothingItemIds } = snapshot;

  const handleSaveOutfit = async () => {
    if (!accessToken) {
      setError('Login is required.');
      return;
    }

    setSavingOutfit(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const normalizedOutfitName = outfitName.trim() || 'Virtual fitting outfit';
      const response = await createOutfit(accessToken, {
        name: normalizedOutfitName,
        description: 'Saved from virtual fitting preview.',
        clothing_item_ids: clothingItemIds,
        preview_media_asset_id: previewAsset.id,
      });

      setSavedOutfitId(response.data.id);
      setSuccessMessage('Saved to outfits.');
    } catch (nextError) {
      setError(getApiErrorMessage(nextError, 'Could not save the outfit.'));
    } finally {
      setSavingOutfit(false);
    }
  };

  const handleSharePreview = () => {
    router.push({
      pathname: '/post-create',
      params: {
        itemIds: clothingItemIds.join(','),
        mediaAssetId: previewAsset.id,
      },
    });
  };

  return (
    <ScreenScrollView>
      <BackButton style={styles.backButton} onPress={navigateToOutfits} />

      <View style={styles.resultCard}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>VIRTUAL TRY-ON</Text>
          <Text style={styles.title}>Virtual fitting result</Text>
          <Text style={styles.subtitle}>Review the preview, then save it as an outfit or share it as a post.</Text>
        </View>

        <Image
          source={{ uri: resolveBackendMediaUrl(previewAsset.storage_url) }}
          style={styles.previewImage}
          resizeMode="contain"
        />

        <View style={styles.outfitNameField}>
          <Text style={styles.outfitNameLabel}>Outfit name</Text>
          <TextInput
            style={styles.outfitNameInput}
            value={outfitName}
            onChangeText={setOutfitName}
            placeholder="Outfit name"
            placeholderTextColor={colors.muted}
            maxLength={40}
            returnKeyType="done"
          />
        </View>

        <ActionButton
          title={savingOutfit ? 'Saving' : 'Save to outfits'}
          icon="bookmark-outline"
          loading={savingOutfit}
          onPress={() => void handleSaveOutfit()}
          disabled={savingOutfit}
          style={styles.saveButton}
        />

        <Pressable
          style={({ pressed }) => [styles.secondaryActionButton, getPressedStyle(pressed)]}
          onPress={handleSharePreview}
        >
          <Ionicons name="share-social-outline" size={18} color={colors.text} />
          <Text style={styles.secondaryActionButtonText}>Share as post</Text>
        </Pressable>

        {savedOutfitId ? (
          <Pressable
            style={({ pressed }) => [styles.secondaryActionButton, getPressedStyle(pressed)]}
            onPress={() => router.push({ pathname: '/outfits/[id]', params: { id: savedOutfitId } })}
          >
            <Ionicons name="albums-outline" size={18} color={colors.text} />
            <Text style={styles.secondaryActionButtonText}>View saved outfit</Text>
          </Pressable>
        ) : null}
      </View>

      {successMessage ? <InfoBanner title="Done" body={successMessage} /> : null}
      {error ? <ErrorBanner message={error} /> : null}
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  backButton: {
    marginBottom: spacing.lg,
  },
  resultCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.card,
  },
  header: {
    marginBottom: spacing.md,
  },
  eyebrow: {
    fontSize: 11,
    lineHeight: 15,
    ...fontStyles.bold,
    letterSpacing: 1.2,
    color: colors.accent,
  },
  title: {
    marginTop: 4,
    fontSize: 24,
    lineHeight: 30,
    ...fontStyles.bold,
    color: colors.text,
  },
  subtitle: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
  previewImage: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.line,
  },
  outfitNameField: {
    gap: 8,
    marginTop: spacing.md,
  },
  outfitNameLabel: {
    fontSize: 13,
    lineHeight: 18,
    ...fontStyles.bold,
    color: colors.text,
  },
  outfitNameInput: {
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    fontSize: 14,
    color: colors.text,
  },
  saveButton: {
    marginTop: spacing.md,
  },
  secondaryActionButton: {
    minHeight: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: spacing.sm,
  },
  secondaryActionButtonText: {
    fontSize: 14,
    ...fontStyles.bold,
    color: colors.text,
  },
});