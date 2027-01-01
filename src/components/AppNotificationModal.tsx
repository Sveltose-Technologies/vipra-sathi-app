import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather as Icon } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { AppNotify, NotifyPayload, NotifyType } from '../utils/appNotify';

const PRIMARY_MAROON = '#8B1D1D';

export const AppNotificationModal: React.FC = () => {
  const { isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(false);
  const [payload, setPayload] = useState<NotifyPayload | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const anim = useRef(new Animated.Value(0)).current;

  const hideToast = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    Animated.timing(anim, {
      toValue: 0,
      duration: 180,
      useNativeDriver: true,
    }).start(() => {
      setVisible(false);
    });
  };

  useEffect(() => {
    AppNotify.register((nextPayload: NotifyPayload) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }

      setPayload(nextPayload);
      setVisible(true);
      anim.setValue(0);
      Animated.timing(anim, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }).start();

      const autoDuration = nextPayload.duration ?? 3000;
      if (autoDuration > 0) {
        timerRef.current = setTimeout(() => {
          hideToast();
        }, autoDuration);
      }
    });

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      AppNotify.unregister();
    };
  }, []);

  if (!visible || !payload) return null;

  const type: NotifyType = payload.type || 'info';

  // Vipra Saarthi Maroon & Cream Theme Tokens (Zero elevation / shadows)
  const cardBg = isDark ? '#2B1B1B' : PRIMARY_MAROON;
  const borderCol = isDark ? '#5C2424' : '#731515';
  const accentCol = isDark ? '#FCA5A5' : '#FDE8E8';
  const textPrimary = isDark ? '#F8E6CE' : '#FFFFFF';
  const textMuted = isDark ? '#E5C8A8' : '#FDE8E8';
  const badgeBg = isDark ? '#3D2222' : 'rgba(255, 255, 255, 0.16)';
  const badgeBorder = isDark ? '#6E2B2B' : 'rgba(255, 255, 255, 0.28)';

  const getTypeIcon = () => {
    switch (type) {
      case 'success':
        return 'check-circle' as const;
      case 'error':
        return 'alert-circle' as const;
      case 'warning':
        return 'alert-triangle' as const;
      case 'info':
      default:
        return 'info' as const;
    }
  };

  const iconName = getTypeIcon();
  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [24, 0],
  });

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.toastWrapper,
        { bottom: Math.max(insets.bottom + 14, 24) },
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.toastCard,
          {
            backgroundColor: cardBg,
            borderColor: borderCol,
            borderLeftColor: accentCol,
            opacity: anim,
            transform: [{ translateY }],
          },
        ]}
      >
        <View
          style={[
            styles.iconBadge,
            {
              backgroundColor: badgeBg,
              borderColor: badgeBorder,
            },
          ]}
        >
          <Icon name={iconName} size={17} color={accentCol} />
        </View>

        <View style={styles.textCol}>
          <Text style={[styles.titleText, { color: textPrimary }]} numberOfLines={2}>
            {payload.text1}
          </Text>
          {Boolean(payload.text2 && payload.text2.trim()) && (
            <Text style={[styles.messageText, { color: textMuted }]} numberOfLines={3}>
              {payload.text2}
            </Text>
          )}
        </View>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  toastWrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    alignItems: 'center',
  },
  toastCard: {
    width: '100%',
    maxWidth: 420,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderLeftWidth: 4,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  iconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  textCol: {
    flex: 1,
  },
  titleText: {
    fontSize: 12.5,
    fontWeight: '700',
    lineHeight: 17,
  },
  messageText: {
    fontSize: 11.5,
    marginTop: 2,
    lineHeight: 16,
  },
});
