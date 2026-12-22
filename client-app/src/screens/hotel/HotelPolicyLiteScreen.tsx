import React, { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { fetchHotelDetail } from '@/api/goods';
import { TEMP_HOTEL_COVERS } from '@/assets/tempImages';
import { ErrorView, LoadingView } from '@/components/common/StateViews';
import PublishedHotelInfo from '@/components/hotel/PublishedHotelInfo';
import HomeIcon from '@/components/home/HomeIcon';
import LiteDetailBottomBar, {
  LITE_DETAIL_BAR_HEIGHT,
} from '@/components/hotel/lite/LiteDetailBottomBar';
import { liteShared } from '@/components/hotel/lite/liteShared';
import { colors } from '@/config/theme';
import type { RootStackParamList } from '@/navigation/types';
import type { GoodsDetail } from '@/types/models';


export default function HotelPolicyLiteScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const params = useRoute<RouteProp<RootStackParamList, 'HotelPolicyLite'>>().params;

  const [detail, setDetail] = useState<GoodsDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setDetail(await fetchHotelDetail(params.id));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <LoadingView />;
  if (error || !detail) return <ErrorView message={error} onRetry={() => void load()} />;

  return (
    <View style={liteShared.root}>
      <SafeAreaView style={liteShared.safe} edges={['top']}>
        <View style={liteShared.topBar}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
            <HomeIcon name="arrowLeft" size={20} color={colors.primary} />
          </Pressable>
          <Text style={liteShared.topTitle} numberOfLines={1}>
            {t('hotels.detail.policies.title')}
          </Text>
        </View>

        <ScrollView
          style={liteShared.flex}
          contentContainerStyle={[liteShared.main, styles.mainWithBar]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <Image
              source={detail.images?.[0] ? { uri: detail.images[0] } : TEMP_HOTEL_COVERS[0]}
              style={styles.headerImage}
              resizeMode="cover"
            />
          </View>

          <PublishedHotelInfo lite detail={detail} section="policies" />
        </ScrollView>
      </SafeAreaView>

      <LiteDetailBottomBar
        priceFrom={detail.minPrice}
        priceCode={detail.currency}
        onPress={() => navigation.navigate('HotelDetailLite', { id: detail.id })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  /* 底栏是绝对定位的,给滚动区留出它的高度 */
  mainWithBar: { paddingBottom: LITE_DETAIL_BAR_HEIGHT + 24 },

  header: { width: '100%', height: 180, borderRadius: 24, overflow: 'hidden' },
  headerImage: { width: '100%', height: '100%' },
});
