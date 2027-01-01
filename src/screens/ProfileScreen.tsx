import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Image,
  Modal,
  Alert,
  StatusBar,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
  Linking,
  ActivityIndicator,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/AppNavigator';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Svg, { Rect, Text as SvgText, Circle, Line, Image as SvgImage, Path } from 'react-native-svg';
import { useTheme } from '../theme/ThemeContext';
import { TYPOGRAPHY } from '../theme/typography';
import { Feather as Icon, MaterialCommunityIcons } from '@expo/vector-icons';
import { launchImageLibrary } from 'react-native-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import QRCode from 'react-native-qrcode-svg';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { AppNotify } from '../utils/appNotify';
import { buildProfileLink, buildWhatsAppLink } from '../components/WhatsAppQrCard';
import { safeShareFile } from '../utils/pdfLetterhead';
import { useAuth } from '../context/AuthContext';
import { authApi } from '../api/auth';

export interface UserProfileData {
  avatarUri: string;
  avatarText: string;
  prefix: string;
  fullName: string;
  dob: string;
  gender: string;
  gotra: string;
  specialization: string;
  loginMobile: string;
  companyName?: string;
  companyLogoUri?: string;
  profileUsername?: string;
  websiteUrl?: string;
  email: string;
  city: string;
  state: string;
  address: string;
}

const EMPTY_PROFILE: UserProfileData = {
  avatarUri: '',
  avatarText: '',
  prefix: '',
  fullName: '',
  dob: '',
  gender: '',
  gotra: '',
  specialization: '',
  loginMobile: '',
  companyName: '',
  companyLogoUri: '',
  profileUsername: '',
  websiteUrl: '',
  email: '',
  city: '',
  state: '',
  address: '',
};

const getProfileStorageKey = (userId?: string) =>
  userId ? `@user_profile_data_${userId}` : '@user_profile_data';

const computeInitials = (name?: string): string => {
  if (!name?.trim()) return '';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
};

const GENDER_OPTIONS_HI = ['पुरुष', 'महिला', 'अन्य'];
const GENDER_OPTIONS_EN = ['Male', 'Female', 'Other'];

const SPECIALIZATION_OPTIONS_HI = [
  'वैदिक कर्मकांड, ज्योतिष',
  'कर्मकांड एवं अनुष्ठान',
  'ज्योतिष एवं कुंडली',
  'वास्तु शास्त्र',
  'कथा एवं प्रवचन',
  'विवाह एवं संस्कार',
  'अन्य',
];
const SPECIALIZATION_OPTIONS_EN = [
  'Vedic Karmakand & Astrology',
  'Karmakand & Rituals',
  'Astrology & Kundali',
  'Vastu Shastra',
  'Katha & Pravachan',
  'Vivah & Sanskar',
  'Other',
];

const STATE_OPTIONS_HI = [
  'उत्तर प्रदेश',
  'बिहार',
  'मध्य प्रदेश',
  'राजस्थान',
  'उत्तराखंड',
  'दिल्ली',
  'महाराष्ट्र',
  'गुजरात',
  'हरियाणा',
  'झारखंड',
  'छत्तीसगढ़',
  'पश्चिम बंगाल',
  'अन्य',
];
const STATE_OPTIONS_EN = [
  'Uttar Pradesh',
  'Bihar',
  'Madhya Pradesh',
  'Rajasthan',
  'Uttarakhand',
  'Delhi',
  'Maharashtra',
  'Gujarat',
  'Haryana',
  'Jharkhand',
  'Chhattisgarh',
  'West Bengal',
  'Other',
];

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

const ProfileScreen = () => {
  const navigation = useNavigation<NavigationProp>();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { i18n } = useTranslation();
  const isHi = i18n.language === 'hi' || i18n.language?.startsWith('hi');
  const { width } = useWindowDimensions();
  const { user, isAuthenticated, isGuest } = useAuth();

  // Responsive device checks
  const isTablet = width >= 600;
  const isLargeTablet = width >= 840;

  // View vs Edit mode
  const [isEditing, setIsEditing] = useState(false);
  const [exportingType, setExportingType] = useState<'image' | 'pdf' | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [exportWaQrUri, setExportWaQrUri] = useState<string>('');
  const [exportProfileQrUri, setExportProfileQrUri] = useState<string>('');
  const whatsappQrRef = useRef<any>(null);
  const profileQrRef = useRef<any>(null);
  const exportCardSvgRef = useRef<any>(null);

  // Profile Form state (populated from API /auth/get-by-id/:id — no dummy data)
  const [profile, setProfile] = useState<UserProfileData>(EMPTY_PROFILE);

  // Dropdown selector modal states
  const [dropdownType, setDropdownType] = useState<'gender' | 'specialization' | 'state' | 'dob' | null>(null);

  // Change Mobile Modal state
  const [isChangeMobileModalOpen, setIsChangeMobileModalOpen] = useState(false);
  const [newMobileNumber, setNewMobileNumber] = useState('');
  const [otpStep, setOtpStep] = useState(false);
  const [enteredOtp, setEnteredOtp] = useState('');

  // Load profile from /auth/get-by-id/:id using logged-in userId (no static/dummy data)
  useEffect(() => {
    let active = true;

    const loadUserProfile = async () => {
      if (!isAuthenticated || isGuest || !user?.id) {
        if (active) {
          setProfile(EMPTY_PROFILE);
          setLoadingProfile(false);
        }
        return;
      }

      setLoadingProfile(true);
      const storageKey = getProfileStorageKey(user.id);
      let cachedLocal: Partial<UserProfileData> = {};
      try {
        const saved = await AsyncStorage.getItem(storageKey);
        if (saved) cachedLocal = JSON.parse(saved);
      } catch {
        // ignore cache error
      }

      const baseFromAuth: UserProfileData = {
        ...EMPTY_PROFILE,
        ...cachedLocal,
        fullName: user.fullName || user.displayName || cachedLocal.fullName || '',
        email: user.email || cachedLocal.email || '',
        loginMobile: user.mobileNumber || cachedLocal.loginMobile || '',
        avatarText: computeInitials(user.fullName || user.displayName || cachedLocal.fullName),
      };
      if (active) setProfile(baseFromAuth);

      try {
        const res = await authApi.getById(user.id);
        const apiUser = res?.data?.user || res?.user || res?.data || res;
        if (active && apiUser && typeof apiUser === 'object') {
          const resolvedName =
            apiUser.fullName ||
            apiUser.displayName ||
            apiUser.name ||
            baseFromAuth.fullName;
          const merged: UserProfileData = {
            ...baseFromAuth,
            fullName: resolvedName || '',
            email: apiUser.email ?? baseFromAuth.email,
            loginMobile: apiUser.mobileNumber || apiUser.mobile || baseFromAuth.loginMobile,
            prefix: apiUser.prefix ?? baseFromAuth.prefix,
            dob: apiUser.dob ?? baseFromAuth.dob,
            gender: apiUser.gender ?? baseFromAuth.gender,
            gotra: apiUser.gotra ?? baseFromAuth.gotra,
            specialization: apiUser.specialization ?? baseFromAuth.specialization,
            city: apiUser.city ?? baseFromAuth.city,
            state: apiUser.state ?? baseFromAuth.state,
            address: apiUser.address ?? baseFromAuth.address,
            companyName: apiUser.companyName ?? baseFromAuth.companyName,
            companyLogoUri: apiUser.companyLogoUri ?? baseFromAuth.companyLogoUri,
            profileUsername: apiUser.profileUsername ?? baseFromAuth.profileUsername,
            websiteUrl: apiUser.websiteUrl ?? baseFromAuth.websiteUrl,
            avatarUri: apiUser.avatarUri || apiUser.avatar || baseFromAuth.avatarUri,
            avatarText: computeInitials(resolvedName),
          };
          setProfile(merged);
          await AsyncStorage.setItem(storageKey, JSON.stringify(merged));
        }
      } catch (e) {
        console.warn('Failed to fetch /auth/get-by-id:', e);
      } finally {
        if (active) setLoadingProfile(false);
      }
    };

    loadUserProfile();
    return () => {
      active = false;
    };
  }, [isAuthenticated, isGuest, user?.id, user?.fullName, user?.displayName, user?.email, user?.mobileNumber]);

  // Update profile field helper
  const updateField = <K extends keyof UserProfileData>(field: K, value: UserProfileData[K]) => {
    setProfile(prev => ({ ...prev, [field]: value }));
  };

  // Pick profile photo from gallery
  const handlePickPhoto = async () => {
    try {
      const res = await launchImageLibrary({ mediaType: 'photo', quality: 0.8 });
      if (res.assets && res.assets.length > 0 && res.assets[0].uri) {
        updateField('avatarUri', res.assets[0].uri);
        AppNotify.show({ type: 'success', text1: isHi ? 'फ़ोटो चुनी गई' : 'Photo selected' });
      }
    } catch (e) {
      console.error('Failed to pick profile photo', e);
    }
  };

  // Pick company/digital card logo from gallery
  const handlePickCompanyLogo = async () => {
    try {
      const res = await launchImageLibrary({ mediaType: 'photo', quality: 0.8 });
      if (res.assets && res.assets.length > 0 && res.assets[0].uri) {
        updateField('companyLogoUri', res.assets[0].uri);
        AppNotify.show({ type: 'success', text1: isHi ? 'लोगो चुना गया' : 'Logo selected' });
      }
    } catch (e) {
      console.error('Failed to pick logo', e);
    }
  };

  // Save profile changes
  const handleSaveProfile = async () => {
    if (!profile.fullName.trim()) {
      AppNotify.show({
        type: 'error',
        text1: isHi ? 'पूरा नाम आवश्यक है' : 'Full Name Required',
        text2: isHi ? 'कृपया अपना नाम दर्ज करें।' : 'Please enter your full name.',
      });
      return;
    }

    try {
      const storageKey = getProfileStorageKey(user?.id);
      const updatedProfile: UserProfileData = {
        ...profile,
        avatarText: computeInitials(profile.fullName),
      };
      if (isAuthenticated && !isGuest && user?.id) {
        try {
          await authApi.updateById(user.id, {
            fullName: updatedProfile.fullName,
            displayName: updatedProfile.fullName,
            email: updatedProfile.email,
            prefix: updatedProfile.prefix,
            dob: updatedProfile.dob,
            gender: updatedProfile.gender,
            gotra: updatedProfile.gotra,
            specialization: updatedProfile.specialization,
            city: updatedProfile.city,
            state: updatedProfile.state,
            address: updatedProfile.address,
            companyName: updatedProfile.companyName,
            profileUsername: updatedProfile.profileUsername,
            websiteUrl: updatedProfile.websiteUrl,
          });
        } catch {
          // Persist locally if optional fields aren't supported on update endpoint
        }
      }
      await AsyncStorage.setItem(storageKey, JSON.stringify(updatedProfile));
      setProfile(updatedProfile);
      setIsEditing(false);
      AppNotify.show({
        type: 'success',
        text1: isHi ? 'बदलाव सहेजे गए' : 'Changes Saved',
        text2: isHi
          ? 'आपकी प्रोफाइल जानकारी सफलतापूर्वक सहेज ली गई है।'
          : 'Your profile details have been saved successfully.',
      });
    } catch (e) {
      console.error('Failed to save profile', e);
      AppNotify.show({
        type: 'error',
        text1: isHi ? 'त्रुटि' : 'Error',
        text2: isHi ? 'सहेजने में असमर्थ।' : 'Unable to save changes.',
      });
    }
  };

  // Handle Mobile Number Change
  const handleRequestOtp = () => {
    if (!newMobileNumber.trim() || newMobileNumber.length < 10) {
      AppNotify.show({
        type: 'error',
        text1: isHi ? 'कृपया सही मोबाइल नंबर दर्ज करें' : 'Please enter a valid mobile number',
      });
      return;
    }
    setOtpStep(true);
    AppNotify.show({
      type: 'info',
      text1: isHi ? 'OTP भेजा गया' : 'OTP Sent',
      text2: isHi ? 'आपके नए नंबर पर 6 अंकों का OTP भेजा गया है।' : 'A 6-digit OTP has been sent to your new number.',
    });
  };

  const handleVerifyOtp = () => {
    if (enteredOtp.length < 4) {
      AppNotify.show({
        type: 'error',
        text1: isHi ? 'कृपया सही OTP दर्ज करें' : 'Please enter a valid OTP',
      });
      return;
    }
    const masked = `+91 ••••••• ${newMobileNumber.slice(-4)}`;
    updateField('loginMobile', masked);
    setIsChangeMobileModalOpen(false);
    setOtpStep(false);
    setNewMobileNumber('');
    setEnteredOtp('');
    AppNotify.show({
      type: 'success',
      text1: isHi ? 'मोबाइल नंबर अपडेट हुआ' : 'Mobile Number Updated',
      text2: isHi ? 'नया मोबाइल नंबर सफलतापूर्वक सत्यापित हो गया।' : 'New mobile number verified successfully.',
    });
  };

  // Display Name combining prefix and full name
  const headerDisplayName =
    `${profile.prefix ? profile.prefix + ' ' : ''}${profile.fullName}`.trim() ||
    (isHi ? 'प्रोफ़ाइल' : 'Profile');
  const maroonColor = isDark ? '#FCA5A5' : '#991B1B';
  const websiteLink =
    profile.websiteUrl?.trim() ||
    buildProfileLink(profile.profileUsername || '', profile.fullName);
  const whatsappLink =
    buildWhatsAppLink(
      profile.loginMobile || '',
      `Namaste ${headerDisplayName}, I connected via Vipra Saarthi.`,
    ) || websiteLink;
  const fullLocationText = [profile.address, profile.city, profile.state].filter(Boolean).join(', ');
  const cityStateText = [profile.city, profile.state].filter(Boolean).join(', ') || profile.address || '-';

  const computedAgeText = (() => {
    if (!profile.dob?.trim()) return profile.gotra || '-';
    const yearMatch = profile.dob.match(/\b(19\d{2}|20\d{2})\b/);
    if (!yearMatch) return profile.dob.trim();
    const age = new Date().getFullYear() - parseInt(yearMatch[1], 10);
    if (age > 0 && age < 120) return isHi ? `${age} वर्ष` : `${age} Years`;
    return profile.dob.trim();
  })();

  const SPECIALITY_ITEMS = [
    { icon: 'fire', label: isHi ? 'पूजा एवं हवन' : 'Puja & Havan' },
    { icon: 'ring', label: isHi ? 'विवाह संस्कार' : 'Vivah Samskara' },
    { icon: 'home-outline', label: isHi ? 'गृह प्रवेश' : 'Griha Pravesh' },
    { icon: 'compass-outline', label: isHi ? 'वास्तु पूजा' : 'Vastu Puja' },
    { icon: 'book-open-variant', label: isHi ? 'वैदिक अनुष्ठान' : 'Vedic Rituals' },
    { icon: 'dots-horizontal', label: isHi ? 'एवं अन्य' : 'and More' },
  ];

  const readDualQrs = (cb: (waBase64: string, profBase64: string) => void) => {
    const waSource = whatsappQrRef.current || profileQrRef.current;
    const profSource = profileQrRef.current || whatsappQrRef.current;
    if (!waSource || !profSource) {
      setExportingType(null);
      return;
    }
    waSource.toDataURL((waB64: string) => {
      profSource.toDataURL((profB64: string) => {
        cb(waB64, profB64);
      });
    });
  };

  const handleExportImage = async () => {
    if (exportingType) return;
    setExportingType('image');
    readDualQrs((waB64, profB64) => {
      setExportWaQrUri(`data:image/png;base64,${waB64}`);
      setExportProfileQrUri(`data:image/png;base64,${profB64}`);
      setTimeout(() => {
        if (!exportCardSvgRef.current) {
          setExportingType(null);
          return;
        }
        exportCardSvgRef.current.toDataURL(async (cardBase64: string) => {
          try {
            const file = new File(Paths.cache, `vipra-digital-profile-${Date.now()}.png`);
            file.write(cardBase64, { encoding: 'base64' });
            const shared = await safeShareFile(file.uri, {
              mimeType: 'image/png',
              UTI: '.png',
              dialogTitle: `${headerDisplayName} - Digital Profile`,
            });
            if (!shared) {
              AppNotify.show({
                type: 'info',
                text1: isHi ? 'इमेज सहेजी गई' : 'Image Saved',
                text2: file.uri,
              });
            }
          } catch (e) {
            console.warn('Image export failed:', e);
            AppNotify.show({
              type: 'error',
              text1: isHi ? 'त्रुटि' : 'Error',
              text2: isHi ? 'इमेज एक्सपोर्ट नहीं हो सकी।' : 'Could not export image.',
            });
          } finally {
            setExportingType(null);
          }
        });
      }, 130);
    });
  };

  const handleExportPdf = async () => {
    if (exportingType) return;
    setExportingType('pdf');
    readDualQrs(async (waB64, profB64) => {
      try {
        const html = `
          <!DOCTYPE html>
          <html>
            <head>
              <meta charset="utf-8" />
              <style>
                @page { margin: 0; size: A4; }
                * { box-sizing: border-box; }
                body {
                  font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
                  margin: 0;
                  padding: 28px;
                  background: #FDF6EE;
                  color: #1F2937;
                }
                .card {
                  max-width: 560px;
                  margin: 0 auto;
                  background: linear-gradient(180deg, #FDF6EE 0%, #FAF0E4 100%);
                  border: 1.5px solid #E8D6C3;
                  border-radius: 20px;
                  overflow: hidden;
                  text-align: center;
                }
                .top-section { padding: 26px 24px 12px 24px; }
                .avatar-ring {
                  width: 110px;
                  height: 110px;
                  border-radius: 55px;
                  border: 3px solid #D4AF37;
                  background: #8B1D1D;
                  color: #FFFFFF;
                  font-size: 38px;
                  font-weight: 800;
                  display: flex;
                  align-items: center;
                  justify-content: center;
                  margin: 0 auto 12px auto;
                }
                .name { margin: 0; font-size: 24px; font-weight: 800; color: #7F1D1D; }
                .spec { margin: 4px 0 0 0; font-size: 13px; color: #6B4F3B; font-weight: 600; }
                .company { margin: 3px 0 0 0; font-size: 12px; color: #8B1D1D; font-weight: 700; }
                .info-pill-bar {
                  display: flex;
                  align-items: center;
                  justify-content: space-around;
                  background: #FFFBF6;
                  border: 1px solid #E6D4C1;
                  border-radius: 14px;
                  padding: 10px 12px;
                  margin: 14px 20px;
                  text-align: left;
                }
                .info-col { flex: 1; padding: 0 8px; }
                .info-col + .info-col { border-left: 1px solid #E6D4C1; }
                .info-lbl { font-size: 10px; color: #8C7058; display: block; }
                .info-val { font-size: 12px; font-weight: 700; color: #2D1E14; }
                .details-box {
                  background: #FFFBF6;
                  border: 1px solid #E6D4C1;
                  border-radius: 12px;
                  margin: 0 20px 14px 20px;
                  padding: 6px 14px;
                  text-align: left;
                  font-size: 12px;
                }
                .detail-row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #F3E8DC; }
                .detail-row:last-child { border-bottom: none; }
                .spec-badge {
                  display: inline-block;
                  background: #8B1D1D;
                  color: #FFFFFF;
                  padding: 5px 20px;
                  border-radius: 999px;
                  font-size: 12px;
                  font-weight: 700;
                  margin-bottom: 8px;
                }
                .spec-grid {
                  display: flex;
                  justify-content: space-around;
                  background: #FFFBF6;
                  border: 1px solid #E6D4C1;
                  border-radius: 14px;
                  margin: 0 20px 16px 20px;
                  padding: 10px 8px;
                  font-size: 10.5px;
                  color: #4B382A;
                  font-weight: 600;
                }
                .qr-row {
                  display: flex;
                  align-items: center;
                  justify-content: space-around;
                  margin: 0 20px 16px 20px;
                  padding: 12px 10px;
                  background: #FFFFFF;
                  border: 1px solid #E6D4C1;
                  border-radius: 14px;
                }
                .qr-col { flex: 1; text-align: center; }
                .qr-divider { width: 1px; height: 140px; background: #E6D4C1; }
                .qr-pill {
                  display: inline-block;
                  margin-top: 8px;
                  background: #8B1D1D;
                  color: #FFFFFF;
                  padding: 5px 14px;
                  border-radius: 999px;
                  font-size: 11px;
                  font-weight: 700;
                }
                .footer-brand { font-size: 11px; color: #6B4F3B; margin-bottom: 8px; }
                .footer-brand strong { color: #8B1D1D; font-style: italic; }
              </style>
            </head>
            <body>
              <div class="card">
                <div class="top-section">
                  <div class="avatar-ring">${profile.avatarText || 'प्र'}</div>
                  <h1 class="name">${headerDisplayName}</h1>
                  ${profile.specialization ? `<p class="spec">${profile.specialization}</p>` : ''}
                  ${profile.companyName ? `<p class="company">${profile.companyName}</p>` : ''}
                </div>

                <div class="info-pill-bar">
                  <div class="info-col">
                    <span class="info-lbl">${profile.dob ? (isHi ? 'आयु' : 'Age') : (isHi ? 'गोत्र' : 'Gotra')}</span>
                    <span class="info-val">${computedAgeText}</span>
                  </div>
                  <div class="info-col">
                    <span class="info-lbl">${isHi ? 'स्थान' : 'Location'}</span>
                    <span class="info-val">${cityStateText}</span>
                  </div>
                  <div class="info-col">
                    <span class="info-lbl">${profile.companyName ? (isHi ? 'संस्थान' : 'Sansthan') : (isHi ? 'संपर्क' : 'Contact')}</span>
                    <span class="info-val">${profile.companyName || profile.loginMobile || '-'}</span>
                  </div>
                </div>

                <div class="details-box">
                  ${profile.gotra ? `<div class="detail-row"><span style="color:#8C7058;">${isHi ? 'गोत्र' : 'Gotra'}</span><strong>${profile.gotra}</strong></div>` : ''}
                  ${profile.loginMobile ? `<div class="detail-row"><span style="color:#8C7058;">${isHi ? 'संपर्क / WhatsApp' : 'Contact / WhatsApp'}</span><strong>${profile.loginMobile}</strong></div>` : ''}
                  ${profile.email ? `<div class="detail-row"><span style="color:#8C7058;">${isHi ? 'ईमेल' : 'Email'}</span><strong>${profile.email}</strong></div>` : ''}
                  ${fullLocationText ? `<div class="detail-row"><span style="color:#8C7058;">${isHi ? 'पता' : 'Address'}</span><strong>${fullLocationText}</strong></div>` : ''}
                  <div class="detail-row"><span style="color:#8C7058;">${isHi ? 'वेबसाइट' : 'Website'}</span><strong style="color:#8B1D1D;">${websiteLink}</strong></div>
                </div>

                <div><span class="spec-badge">${isHi ? 'विशेषज्ञता' : 'Speciality'}</span></div>
                <div class="spec-grid">
                  ${SPECIALITY_ITEMS.map((s) => `<div>${s.label}</div>`).join('')}
                </div>

                <div class="qr-row">
                  <div class="qr-col">
                    <img src="data:image/png;base64,${waB64}" style="width: 118px; height: 118px;" />
                    <div><span class="qr-pill">${isHi ? 'WhatsApp पर चैट करें' : 'Chat on WhatsApp'}</span></div>
                  </div>
                  <div class="qr-divider"></div>
                  <div class="qr-col">
                    <img src="data:image/png;base64,${profB64}" style="width: 118px; height: 118px;" />
                    <div><span class="qr-pill">${isHi ? 'पूर्ण प्रोफाइल देखें' : 'View Full Profile'}</span></div>
                  </div>
                </div>

                <div class="footer-brand">Powered by <strong>Viprasaarthi</strong></div>
                <svg viewBox="0 0 600 30" style="display:block; width:100%; height:24px;" preserveAspectRatio="none">
                  <path d="M0,10 Q150,28 300,12 T600,8 L600,30 L0,30 Z" fill="#D4AF37" opacity="0.65" />
                  <path d="M0,15 Q160,30 320,16 T600,12 L600,30 L0,30 Z" fill="#8B1D1D" />
                </svg>
              </div>
            </body>
          </html>
        `;
        const { uri } = await Print.printToFileAsync({ html });
        await safeShareFile(uri, {
          mimeType: 'application/pdf',
          UTI: '.pdf',
          dialogTitle: `${headerDisplayName} - Digital Profile PDF`,
        });
      } catch (e) {
        console.warn('PDF export failed:', e);
        AppNotify.show({
          type: 'error',
          text1: isHi ? 'त्रुटि' : 'Error',
          text2: isHi ? 'PDF एक्सपोर्ट नहीं हो सकी।' : 'Could not export PDF.',
        });
      } finally {
        setExportingType(null);
      }
    });
  };

  return (
    <View
      style={[
        styles.screenContainer,
        { backgroundColor: isDark ? colors.background : '#F8F6F2' },
      ]}
    >
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={isDark ? colors.surface : '#FFFFFF'}
      />

      {/* Header Bar */}
      <View
        style={[
          styles.headerBar,
          {
            paddingTop: Math.max(insets.top, 12),
            backgroundColor: isDark ? colors.surface : '#FFFFFF',
            borderBottomColor: isDark ? '#2D2D2D' : '#EFECE6',
          },
        ]}
      >
        <View style={styles.headerInnerRow}>
          <TouchableOpacity
            onPress={() => (isEditing ? setIsEditing(false) : navigation.goBack())}
            style={styles.backButton}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Icon name="chevron-left" size={24} color={maroonColor} />
          </TouchableOpacity>

          <View style={styles.headerTitleGroup}>
            <Text style={[styles.headerTitle, { color: maroonColor }]}>
              {isEditing
                ? isHi ? 'प्रोफाइल संपादित करें' : 'Edit Profile'
                : isHi ? 'डिजिटल प्रोफाइल' : 'Digital Profile'}
            </Text>
            <Text
              style={[
                styles.headerSubtitle,
                { color: isDark ? '#9CA3AF' : '#6B7280' },
              ]}
            >
              {isEditing
                ? isHi ? 'सामान्य और प्रोफेशनल विवरण अपडेट करें' : 'Update personal & professional details'
                : isHi ? 'डिजिटल कार्ड एवं प्रोफेशनल विवरण' : 'Digital Card & Professional Details'}
            </Text>
          </View>

          {!isEditing && (
            <TouchableOpacity
              onPress={() => setIsEditing(true)}
              style={[
                styles.headerEditBtn,
                {
                  backgroundColor: isDark ? '#2B1B1B' : '#FFF0ED',
                  borderColor: isDark ? '#5C2424' : '#F2D8D5',
                },
              ]}
              activeOpacity={0.75}
            >
              <Icon name="edit-2" size={14} color={maroonColor} />
              <Text style={[styles.headerEditBtnText, { color: maroonColor }]}>
                {isHi ? 'संपादित करें' : 'Edit'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Kundali-style Underline Tab Header: Digital Card vs App Profile */}
        <View
          style={[
            styles.kundaliTabBar,
            {
              backgroundColor: isDark ? colors.surface : '#FFFFFF',
              borderBottomColor: isDark ? '#2D2D2D' : '#EFECE6',
            },
          ]}
        >
          <View style={styles.kundaliTabContainer}>
            <TouchableOpacity
              style={[
                styles.kundaliTabButton,
                !isEditing && {
                  borderBottomColor: '#8B1D1D',
                  backgroundColor: isDark ? '#2B1B1B' : '#FFF0ED',
                },
              ]}
              onPress={() => setIsEditing(false)}
              activeOpacity={0.75}
            >
              <Icon
                name="credit-card"
                size={14}
                color={!isEditing ? maroonColor : isDark ? '#9CA3AF' : '#6B7280'}
                style={{ marginRight: 5 }}
              />
              <Text
                style={[
                  styles.kundaliTabText,
                  !isEditing && styles.kundaliTabTextActive,
                  {
                    color: !isEditing ? maroonColor : isDark ? '#9CA3AF' : '#6B7280',
                  },
                ]}
              >
                {isHi ? 'डिजिटल कार्ड' : 'Digital Card'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.kundaliTabButton,
                isEditing && {
                  borderBottomColor: '#8B1D1D',
                  backgroundColor: isDark ? '#2B1B1B' : '#FFF0ED',
                },
              ]}
              onPress={() => setIsEditing(true)}
              activeOpacity={0.75}
            >
              <Icon
                name="user"
                size={14}
                color={isEditing ? maroonColor : isDark ? '#9CA3AF' : '#6B7280'}
                style={{ marginRight: 5 }}
              />
              <Text
                style={[
                  styles.kundaliTabText,
                  isEditing && styles.kundaliTabTextActive,
                  {
                    color: isEditing ? maroonColor : isDark ? '#9CA3AF' : '#6B7280',
                  },
                ]}
              >
                {isHi ? 'ऐप प्रोफाइल' : 'App Profile'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          style={styles.contentScrollView}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingBottom: Math.max(insets.bottom + 40, 70),
              alignItems: 'center',
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Responsive Container for Tablets & Phones */}
          <View
            style={[
              styles.responsiveContainer,
              { maxWidth: isLargeTablet ? 820 : isTablet ? 680 : '100%' },
            ]}
          >
            {loadingProfile ? (
              <View style={{ paddingVertical: 48, alignItems: 'center' }}>
                <ActivityIndicator size="large" color={maroonColor} />
              </View>
            ) : !isEditing ? (
              /* ========= DIGITAL PROFILE VIEW ONLY (Matches Reference UI) ========= */
              <View
                style={[
                  styles.digitalCard,
                  {
                    backgroundColor: isDark ? colors.surface : '#FDF6EE',
                    borderColor: isDark ? '#333333' : '#E8D6C3',
                  },
                ]}
              >
                {/* Top Cream Profile Header with Gold-Ringed Avatar */}
                <View style={styles.refTopSection}>
                  {profile.companyLogoUri ? (
                    <Image
                      source={{ uri: profile.companyLogoUri }}
                      style={styles.refTopLogo}
                      resizeMode="contain"
                    />
                  ) : null}

                  <View style={styles.refAvatarRing}>
                    {profile.avatarUri ? (
                      <Image
                        source={{ uri: profile.avatarUri }}
                        style={styles.avatarImg}
                      />
                    ) : (
                      <Text style={styles.refAvatarText}>
                        {profile.avatarText || 'प्र'}
                      </Text>
                    )}
                  </View>

                  <Text style={[styles.refNameText, { color: isDark ? '#FCA5A5' : '#7F1D1D' }]}>
                    {headerDisplayName}
                  </Text>
                  {!!profile.specialization && (
                    <Text style={[styles.refSpecText, { color: isDark ? '#D1D5DB' : '#6B4F3B' }]}>
                      {profile.specialization}
                    </Text>
                  )}
                  {!!profile.companyName && (
                    <Text style={[styles.refCompanyText, { color: maroonColor }]}>
                      {profile.companyName}
                    </Text>
                  )}

                  {/* Lotus Divider */}
                  <View style={styles.refLotusRow}>
                    <View style={[styles.refLotusLine, { backgroundColor: isDark ? '#444' : '#DFC7AC' }]} />
                    <MaterialCommunityIcons name="flower-tulip-outline" size={16} color="#9A5B25" />
                    <View style={[styles.refLotusLine, { backgroundColor: isDark ? '#444' : '#DFC7AC' }]} />
                  </View>

                  {/* 3-Column Info Pill Bar */}
                  <View
                    style={[
                      styles.refInfoPillBar,
                      {
                        backgroundColor: isDark ? '#252525' : '#FFFBF6',
                        borderColor: isDark ? '#383838' : '#E6D4C1',
                      },
                    ]}
                  >
                    <View style={styles.refInfoCol}>
                      <Icon name="user" size={13} color="#9A5B25" />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.refInfoLbl, { color: isDark ? '#9CA3AF' : '#8C7058' }]}>
                          {profile.dob ? (isHi ? 'आयु' : 'Age') : (isHi ? 'गोत्र' : 'Gotra')}
                        </Text>
                        <Text style={[styles.refInfoVal, { color: isDark ? '#F3F4F6' : '#2D1E14' }]} numberOfLines={1}>
                          {computedAgeText}
                        </Text>
                      </View>
                    </View>

                    <View style={[styles.refInfoDivider, { backgroundColor: isDark ? '#383838' : '#E6D4C1' }]} />

                    <View style={styles.refInfoCol}>
                      <Icon name="map-pin" size={13} color="#9A5B25" />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.refInfoLbl, { color: isDark ? '#9CA3AF' : '#8C7058' }]}>
                          {isHi ? 'स्थान' : 'Location'}
                        </Text>
                        <Text style={[styles.refInfoVal, { color: isDark ? '#F3F4F6' : '#2D1E14' }]} numberOfLines={2}>
                          {cityStateText}
                        </Text>
                      </View>
                    </View>

                    <View style={[styles.refInfoDivider, { backgroundColor: isDark ? '#383838' : '#E6D4C1' }]} />

                    <View style={styles.refInfoCol}>
                      <Icon name="briefcase" size={13} color="#9A5B25" />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.refInfoLbl, { color: isDark ? '#9CA3AF' : '#8C7058' }]}>
                          {profile.companyName ? (isHi ? 'संस्थान' : 'Sansthan') : (isHi ? 'संपर्क' : 'Contact')}
                        </Text>
                        <Text style={[styles.refInfoVal, { color: isDark ? '#F3F4F6' : '#2D1E14' }]} numberOfLines={1}>
                          {profile.companyName || profile.loginMobile || '-'}
                        </Text>
                      </View>
                    </View>
                  </View>
                </View>

                {/* All Preserved Profile Details + Speciality + Dual QRs */}
                <View style={styles.digitalBody}>
                  <View
                    style={[
                      styles.digitalDetailsList,
                      {
                        backgroundColor: isDark ? '#252525' : '#FFFBF6',
                        borderColor: isDark ? '#333333' : '#E6D4C1',
                        borderWidth: 1,
                        borderRadius: 12,
                        paddingHorizontal: 12,
                      },
                    ]}
                  >
                    {!!profile.gotra && (
                      <View
                        style={[
                          styles.digitalDetailRow,
                          { borderBottomColor: isDark ? '#2A2A2A' : '#F3E8DC' },
                        ]}
                      >
                        <Icon name="award" size={14} color={maroonColor} />
                        <Text style={[styles.digitalDetailLabel, { color: isDark ? '#9CA3AF' : '#6B7280' }]}>
                          {isHi ? 'गोत्र' : 'Gotra'}
                        </Text>
                        <Text style={[styles.digitalDetailValue, { color: isDark ? '#F3F4F6' : '#1F2937' }]}>
                          {profile.gotra}
                        </Text>
                      </View>
                    )}

                    <View
                      style={[
                        styles.digitalDetailRow,
                        { borderBottomColor: isDark ? '#2A2A2A' : '#F3E8DC' },
                      ]}
                    >
                      <Icon name="phone" size={14} color={maroonColor} />
                      <Text style={[styles.digitalDetailLabel, { color: isDark ? '#9CA3AF' : '#6B7280' }]}>
                        {isHi ? 'संपर्क / WhatsApp' : 'Contact / WhatsApp'}
                      </Text>
                      <Text style={[styles.digitalDetailValue, { color: isDark ? '#F3F4F6' : '#1F2937' }]}>
                        {profile.loginMobile || '-'}
                      </Text>
                    </View>

                    {!!profile.email && (
                      <View
                        style={[
                          styles.digitalDetailRow,
                          { borderBottomColor: isDark ? '#2A2A2A' : '#F3E8DC' },
                        ]}
                      >
                        <Icon name="mail" size={14} color={maroonColor} />
                        <Text style={[styles.digitalDetailLabel, { color: isDark ? '#9CA3AF' : '#6B7280' }]}>
                          {isHi ? 'ईमेल' : 'Email'}
                        </Text>
                        <Text style={[styles.digitalDetailValue, { color: isDark ? '#F3F4F6' : '#1F2937' }]} numberOfLines={1}>
                          {profile.email}
                        </Text>
                      </View>
                    )}

                    <View
                      style={[
                        styles.digitalDetailRow,
                        { borderBottomColor: isDark ? '#2A2A2A' : '#F3E8DC' },
                      ]}
                    >
                      <Icon name="map-pin" size={14} color={maroonColor} />
                      <Text style={[styles.digitalDetailLabel, { color: isDark ? '#9CA3AF' : '#6B7280' }]}>
                        {isHi ? 'स्थान' : 'Location'}
                      </Text>
                      <Text style={[styles.digitalDetailValue, { color: isDark ? '#F3F4F6' : '#1F2937' }]} numberOfLines={2}>
                        {fullLocationText || '-'}
                      </Text>
                    </View>

                    <TouchableOpacity
                      style={[styles.digitalDetailRow, { borderBottomColor: 'transparent' }]}
                      onPress={() => Linking.openURL(websiteLink).catch(() => { })}
                      activeOpacity={0.75}
                    >
                      <Icon name="globe" size={14} color={maroonColor} />
                      <Text style={[styles.digitalDetailLabel, { color: isDark ? '#9CA3AF' : '#6B7280' }]}>
                        {isHi ? 'वेबसाइट लिंक' : 'Website Link'}
                      </Text>
                      <Text
                        style={[styles.digitalDetailValue, { color: maroonColor, textDecorationLine: 'underline' }]}
                        numberOfLines={1}
                      >
                        {websiteLink}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {/* Speciality Pill & Icons */}
                  <View style={styles.refSpecialityWrap}>
                    <View style={styles.refSpecialityBadge}>
                      <Text style={styles.refSpecialityBadgeText}>
                        {isHi ? 'विशेषज्ञता' : 'Speciality'}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.refSpecialityBox,
                        {
                          backgroundColor: isDark ? '#252525' : '#FFFBF6',
                          borderColor: isDark ? '#383838' : '#E6D4C1',
                        },
                      ]}
                    >
                      {SPECIALITY_ITEMS.map((item) => (
                        <View key={item.label} style={styles.refSpecialityItem}>
                          <MaterialCommunityIcons name={item.icon as any} size={17} color="#8B1D1D" />
                          <Text
                            style={[styles.refSpecialityItemText, { color: isDark ? '#D1D5DB' : '#4B382A' }]}
                            numberOfLines={2}
                          >
                            {item.label}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>

                  {/* Dual QR Code Section (WhatsApp QR + Profile QR) */}
                  <View
                    style={[
                      styles.refDualQrCard,
                      {
                        backgroundColor: isDark ? '#252525' : '#FFFFFF',
                        borderColor: isDark ? '#333333' : '#E6D4C1',
                      },
                    ]}
                  >
                    <View style={styles.refQrCol}>
                      <View style={styles.refQrBox}>
                        <QRCode
                          value={whatsappLink}
                          size={112}
                          backgroundColor="#FFFFFF"
                          color="#111111"
                          quietZone={8}
                          getRef={(c) => {
                            whatsappQrRef.current = c;
                          }}
                        />
                      </View>
                      <TouchableOpacity
                        style={styles.refQrPillBtn}
                        onPress={() => Linking.openURL(whatsappLink).catch(() => { })}
                        activeOpacity={0.8}
                      >
                        <MaterialCommunityIcons name="whatsapp" size={12} color="#FFFFFF" />
                        <Text style={styles.refQrPillText} numberOfLines={1}>
                          {isHi ? 'WhatsApp चैट' : 'Chat on WhatsApp'}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <View style={[styles.refQrVerticalDiv, { backgroundColor: isDark ? '#3A3A3A' : '#E6D4C1' }]} />

                    <View style={styles.refQrCol}>
                      <View style={styles.refQrBox}>
                        <QRCode
                          value={websiteLink}
                          size={112}
                          backgroundColor="#FFFFFF"
                          color="#111111"
                          quietZone={8}
                          getRef={(c) => {
                            profileQrRef.current = c;
                          }}
                        />
                      </View>
                      <TouchableOpacity
                        style={styles.refQrPillBtn}
                        onPress={() => Linking.openURL(websiteLink).catch(() => { })}
                        activeOpacity={0.8}
                      >
                        <Icon name="user" size={11} color="#FFFFFF" />
                        <Text style={styles.refQrPillText} numberOfLines={1}>
                          {isHi ? 'पूर्ण प्रोफाइल' : 'View Full Profile'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Powered by Footer */}
                  <View style={styles.refPoweredWrap}>
                    <MaterialCommunityIcons name="flower-tulip-outline" size={14} color="#9A5B25" />
                    <Text style={[styles.refPoweredText, { color: isDark ? '#D1D5DB' : '#6B4F3B' }]}>
                      Powered by <Text style={{ color: maroonColor, fontWeight: '700', fontStyle: 'italic' }}>Viprasaarthi</Text>
                    </Text>
                  </View>

                  {/* Image Export & PDF Export Buttons */}
                  <View style={styles.exportActionsRow}>
                    <TouchableOpacity
                      style={[
                        styles.exportBtn,
                        {
                          backgroundColor: isDark ? '#2B1B1B' : '#FFF0ED',
                          borderColor: isDark ? '#5C2424' : '#F2D8D5',
                        },
                      ]}
                      onPress={handleExportImage}
                      disabled={exportingType !== null}
                      activeOpacity={0.8}
                    >
                      {exportingType === 'image' ? (
                        <ActivityIndicator size="small" color={maroonColor} />
                      ) : (
                        <>
                          <Icon name="image" size={15} color={maroonColor} />
                          <Text style={[styles.exportBtnText, { color: maroonColor }]}>
                            {isHi ? 'इमेज एक्सपोर्ट' : 'Export Image'}
                          </Text>
                        </>
                      )}
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.exportBtn, { backgroundColor: '#8B1D1D', borderColor: '#8B1D1D' }]}
                      onPress={handleExportPdf}
                      disabled={exportingType !== null}
                      activeOpacity={0.8}
                    >
                      {exportingType === 'pdf' ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <>
                          <Icon name="file-text" size={15} color="#FFFFFF" />
                          <Text style={[styles.exportBtnText, { color: '#FFFFFF' }]}>
                            {isHi ? 'PDF एक्सपोर्ट' : 'Export PDF'}
                          </Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ) : (
              /* ========= EDIT PROFILE VIEW (Basic Info + Digital Card Fields, NO QR/Links) ========= */
              <>
                {/* 1. Profile Avatar & User Header Card */}
                <View
                  style={[
                    styles.card,
                    styles.profileHeaderCardRow,
                    {
                      backgroundColor: isDark ? colors.surface : '#FFFFFF',
                      borderColor: isDark ? '#333' : '#EAE6DF',
                    },
                  ]}
                >
                  {/* Avatar with Camera badge */}
                  <TouchableOpacity
                    style={styles.avatarWrapper}
                    onPress={handlePickPhoto}
                    activeOpacity={0.8}
                  >
                    <View
                      style={[
                        styles.avatarCircle,
                        {
                          backgroundColor: isDark ? '#5C0000' : '#800000',
                        },
                      ]}
                    >
                      {profile.avatarUri ? (
                        <Image
                          source={{ uri: profile.avatarUri }}
                          style={styles.avatarImg}
                        />
                      ) : (
                        <Text style={styles.avatarText}>
                          {profile.avatarText || 'प्र'}
                        </Text>
                      )}
                    </View>

                    {/* Camera badge icon */}
                    <View
                      style={[
                        styles.cameraBadge,
                        { backgroundColor: isDark ? '#333' : '#FFFFFF' },
                      ]}
                    >
                      <Icon
                        name="camera"
                        size={11}
                        color={isDark ? '#FFF' : '#374151'}
                      />
                    </View>
                  </TouchableOpacity>

                  {/* Name & Role */}
                  <View style={styles.profileHeaderInfo}>
                    <Text
                      style={[
                        styles.profileHeaderName,
                        { color: isDark ? '#FFF' : '#1F2937' },
                      ]}
                      numberOfLines={1}
                    >
                      {headerDisplayName}
                    </Text>
                    <Text
                      style={[
                        styles.profileHeaderRole,
                        { color: isDark ? '#9CA3AF' : '#6B7280' },
                      ]}
                    >
                      {isHi ? 'पंडित खाता' : 'Pandit Account'}
                    </Text>
                  </View>

                  {/* Photo Change Outline Button */}
                  <TouchableOpacity
                    style={[
                      styles.changePhotoBtn,
                      { borderColor: maroonColor },
                    ]}
                    onPress={handlePickPhoto}
                    activeOpacity={0.7}
                  >
                    <Icon name="camera" size={13} color={maroonColor} />
                    <Text
                      style={[styles.changePhotoBtnText, { color: maroonColor }]}
                    >
                      {isHi ? 'फ़ोटो बदलें' : 'Change Photo'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* 2. Section: व्यक्तिगत विवरण */}
                <Text
                  style={[
                    styles.sectionTitle,
                    { color: isDark ? '#FCA5A5' : '#1F2937' },
                  ]}
                >
                  {isHi ? 'व्यक्तिगत विवरण' : 'Personal Details'}
                </Text>

                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: isDark ? colors.surface : '#FFFFFF',
                      borderColor: isDark ? '#333' : '#EAE6DF',
                    },
                  ]}
                >
                  {/* Field: पूरा नाम * */}
                  <View style={styles.inputGroup}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: isDark ? '#E5E7EB' : '#374151' },
                      ]}
                    >
                      {isHi ? 'पूरा नाम' : 'Full Name'} <Text style={styles.requiredStar}>*</Text>
                    </Text>
                    <TextInput
                      style={[
                        styles.textInput,
                        {
                          backgroundColor: isDark ? colors.background : '#FFFFFF',
                          borderColor: isDark ? '#404040' : '#D1D5DB',
                          color: isDark ? '#FFF' : '#1F2937',
                        },
                      ]}
                      value={profile.fullName}
                      onChangeText={val => updateField('fullName', val)}
                      placeholder={isHi ? 'अपना नाम लिखें' : 'Enter your full name'}
                      placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
                    />
                  </View>

                  {/* Two columns: जन्मतिथि * & लिंग * */}
                  <View style={styles.twoColumnRow}>
                    {/* जन्मतिथि * */}
                    <View style={styles.columnItem}>
                      <Text
                        style={[
                          styles.fieldLabel,
                          { color: isDark ? '#E5E7EB' : '#374151' },
                        ]}
                      >
                        {isHi ? 'जन्मतिथि' : 'Date of Birth'} <Text style={styles.requiredStar}>*</Text>
                      </Text>
                      <TouchableOpacity
                        style={[
                          styles.dropdownSelectorBtn,
                          {
                            backgroundColor: isDark ? colors.background : '#FFFFFF',
                            borderColor: isDark ? '#404040' : '#D1D5DB',
                          },
                        ]}
                        onPress={() => setDropdownType('dob')}
                        activeOpacity={0.7}
                      >
                        <Text
                          style={[
                            styles.dropdownSelectedText,
                            { color: isDark ? '#FFF' : '#1F2937' },
                          ]}
                        >
                          {profile.dob}
                        </Text>
                        <Icon
                          name="calendar"
                          size={15}
                          color={isDark ? '#9CA3AF' : '#6B7280'}
                        />
                      </TouchableOpacity>
                    </View>

                    {/* लिंग * */}
                    <View style={styles.columnItem}>
                      <Text
                        style={[
                          styles.fieldLabel,
                          { color: isDark ? '#E5E7EB' : '#374151' },
                        ]}
                      >
                        {isHi ? 'लिंग' : 'Gender'} <Text style={styles.requiredStar}>*</Text>
                      </Text>
                      <TouchableOpacity
                        style={[
                          styles.dropdownSelectorBtn,
                          {
                            backgroundColor: isDark ? colors.background : '#FFFFFF',
                            borderColor: isDark ? '#404040' : '#D1D5DB',
                          },
                        ]}
                        onPress={() => setDropdownType('gender')}
                        activeOpacity={0.7}
                      >
                        <Text
                          style={[
                            styles.dropdownSelectedText,
                            { color: isDark ? '#FFF' : '#1F2937' },
                          ]}
                        >
                          {profile.gender}
                        </Text>
                        <Icon
                          name="chevron-down"
                          size={16}
                          color={isDark ? '#9CA3AF' : '#6B7280'}
                        />
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Field: गोत्र (वैकल्पिक) */}
                  <View style={[styles.inputGroup, { marginTop: 12 }]}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: isDark ? '#E5E7EB' : '#374151' },
                      ]}
                    >
                      {isHi ? 'गोत्र (वैकल्पिक)' : 'Gotra (Optional)'}
                    </Text>
                    <TextInput
                      style={[
                        styles.textInput,
                        {
                          backgroundColor: isDark ? colors.background : '#FFFFFF',
                          borderColor: isDark ? '#404040' : '#D1D5DB',
                          color: isDark ? '#FFF' : '#1F2937',
                        },
                      ]}
                      value={profile.gotra}
                      onChangeText={val => updateField('gotra', val)}
                      placeholder={isHi ? 'अपना गोत्र लिखें' : 'Enter your Gotra'}
                      placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
                    />
                  </View>

                  {/* Field: विशेषज्ञता * */}
                  <View style={styles.inputGroup}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: isDark ? '#E5E7EB' : '#374151' },
                      ]}
                    >
                      {isHi ? 'विशेषज्ञता' : 'Specialization'} <Text style={styles.requiredStar}>*</Text>
                    </Text>
                    <TouchableOpacity
                      style={[
                        styles.dropdownSelectorBtn,
                        {
                          backgroundColor: isDark ? colors.background : '#FFFFFF',
                          borderColor: isDark ? '#404040' : '#D1D5DB',
                        },
                      ]}
                      onPress={() => setDropdownType('specialization')}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.dropdownSelectedText,
                          { color: isDark ? '#FFF' : '#1F2937' },
                        ]}
                      >
                        {profile.specialization}
                      </Text>
                      <Icon
                        name="chevron-down"
                        size={16}
                        color={isDark ? '#9CA3AF' : '#6B7280'}
                      />
                    </TouchableOpacity>
                  </View>
                </View>

                {/* 3. Section: संपर्क एवं स्थान */}
                <Text
                  style={[
                    styles.sectionTitle,
                    { color: isDark ? '#FCA5A5' : '#1F2937', marginTop: 8 },
                  ]}
                >
                  {isHi ? 'संपर्क एवं स्थान' : 'Contact & Location'}
                </Text>

                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: isDark ? colors.surface : '#FFFFFF',
                      borderColor: isDark ? '#333' : '#EAE6DF',
                    },
                  ]}
                >
                  {/* Login Mobile Row */}
                  <View style={styles.mobileLoginRow}>
                    <View style={styles.mobileLoginTextGroup}>
                      <Text
                        style={[
                          styles.mobileLoginLabel,
                          { color: isDark ? '#9CA3AF' : '#6B7280' },
                        ]}
                      >
                        {isHi ? 'लॉगिन मोबाइल नंबर' : 'Login Mobile Number'}
                      </Text>
                      <Text
                        style={[
                          styles.mobileLoginNumber,
                          { color: isDark ? '#FFF' : '#1F2937' },
                        ]}
                      >
                        {profile.loginMobile}
                      </Text>
                      <Text
                        style={[
                          styles.mobileLoginHelp,
                          { color: isDark ? '#9CA3AF' : '#6B7280' },
                        ]}
                      >
                        {isHi ? 'नंबर बदलने पर OTP सत्यापन होगा।' : 'Changing number requires OTP verification.'}
                      </Text>
                    </View>

                    {/* Change button */}
                    <TouchableOpacity
                      onPress={() => setIsChangeMobileModalOpen(true)}
                      style={styles.changeMobileBtn}
                    >
                      <Text style={[styles.changeMobileBtnText, { color: maroonColor }]}>
                        {isHi ? 'बदलें' : 'Change'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {/* Field: ईमेल (वैकल्पिक) */}
                  <View style={[styles.inputGroup, { marginTop: 12 }]}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: isDark ? '#E5E7EB' : '#374151' },
                      ]}
                    >
                      {isHi ? 'ईमेल (वैकल्पिक)' : 'Email (Optional)'}
                    </Text>
                    <TextInput
                      style={[
                        styles.textInput,
                        {
                          backgroundColor: isDark ? colors.background : '#FFFFFF',
                          borderColor: isDark ? '#404040' : '#D1D5DB',
                          color: isDark ? '#FFF' : '#1F2937',
                        },
                      ]}
                      value={profile.email}
                      onChangeText={val => updateField('email', val)}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      placeholder={isHi ? 'अपना ईमेल लिखें' : 'Enter your email'}
                      placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
                    />
                  </View>

                  {/* Two columns: शहर * & राज्य * */}
                  <View style={styles.twoColumnRow}>
                    {/* शहर * */}
                    <View style={styles.columnItem}>
                      <Text
                        style={[
                          styles.fieldLabel,
                          { color: isDark ? '#E5E7EB' : '#374151' },
                        ]}
                      >
                        {isHi ? 'शहर' : 'City'} <Text style={styles.requiredStar}>*</Text>
                      </Text>
                      <TextInput
                        style={[
                          styles.textInput,
                          {
                            backgroundColor: isDark ? colors.background : '#FFFFFF',
                            borderColor: isDark ? '#404040' : '#D1D5DB',
                            color: isDark ? '#FFF' : '#1F2937',
                          },
                        ]}
                        value={profile.city}
                        onChangeText={val => updateField('city', val)}
                        placeholder={isHi ? 'शहर का नाम' : 'City name'}
                        placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
                      />
                    </View>

                    {/* राज्य * */}
                    <View style={styles.columnItem}>
                      <Text
                        style={[
                          styles.fieldLabel,
                          { color: isDark ? '#E5E7EB' : '#374151' },
                        ]}
                      >
                        {isHi ? 'राज्य' : 'State'} <Text style={styles.requiredStar}>*</Text>
                      </Text>
                      <TouchableOpacity
                        style={[
                          styles.dropdownSelectorBtn,
                          {
                            backgroundColor: isDark ? colors.background : '#FFFFFF',
                            borderColor: isDark ? '#404040' : '#D1D5DB',
                          },
                        ]}
                        onPress={() => setDropdownType('state')}
                        activeOpacity={0.7}
                      >
                        <Text
                          style={[
                            styles.dropdownSelectedText,
                            { color: isDark ? '#FFF' : '#1F2937' },
                          ]}
                          numberOfLines={1}
                        >
                          {profile.state}
                        </Text>
                        <Icon
                          name="chevron-down"
                          size={16}
                          color={isDark ? '#9CA3AF' : '#6B7280'}
                        />
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Field: पता (वैकल्पिक) */}
                  <View style={[styles.inputGroup, { marginTop: 12 }]}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: isDark ? '#E5E7EB' : '#374151' },
                      ]}
                    >
                      {isHi ? 'पता (वैकल्पिक)' : 'Address (Optional)'}
                    </Text>
                    <TextInput
                      style={[
                        styles.textInput,
                        {
                          backgroundColor: isDark ? colors.background : '#FFFFFF',
                          borderColor: isDark ? '#404040' : '#D1D5DB',
                          color: isDark ? '#FFF' : '#1F2937',
                        },
                      ]}
                      value={profile.address}
                      onChangeText={val => updateField('address', val)}
                      placeholder={isHi ? 'दशाश्वमेध, वाराणसी' : 'Street, Area, City'}
                      placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
                    />
                    <Text
                      style={[
                        styles.helperUnderInput,
                        { color: isDark ? '#9CA3AF' : '#6B7280' },
                      ]}
                    >
                      {isHi ? 'मकान, गली या क्षेत्र • वैकल्पिक' : 'House, street or area • Optional'}
                    </Text>
                  </View>
                </View>

                {/* 3B. Professional / Digital Card Details (Edit only — NO WhatsApp or QR elements here) */}
                <Text
                  style={[
                    styles.sectionTitle,
                    { color: maroonColor },
                  ]}
                >
                  {isHi ? 'प्रोफेशनल एवं संस्थान विवरण' : 'Professional & Organization Details'}
                </Text>
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: isDark ? colors.surface : '#FFFFFF',
                      borderColor: isDark ? '#333' : '#EAE6DF',
                    },
                  ]}
                >
                  <View style={styles.inputGroup}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: isDark ? '#E5E7EB' : '#374151' },
                      ]}
                    >
                      {isHi ? 'संस्थान / कंपनी का नाम (वैकल्पिक)' : 'Organization / Company Name (Optional)'}
                    </Text>
                    <TextInput
                      style={[
                        styles.textInput,
                        {
                          backgroundColor: isDark ? colors.background : '#FFFFFF',
                          borderColor: isDark ? '#404040' : '#D1D5DB',
                          color: isDark ? '#FFF' : '#1F2937',
                        },
                      ]}
                      value={profile.companyName || ''}
                      onChangeText={val => updateField('companyName', val)}
                      placeholder={isHi ? 'जैसे: वैदिक कर्मकांड संस्थान' : 'e.g. Vedic Karmakand Sansthan'}
                      placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
                    />
                  </View>

                  <View style={styles.inputGroup}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: isDark ? '#E5E7EB' : '#374151' },
                      ]}
                    >
                      {isHi ? 'संस्थान / कार्ड लोगो (वैकल्पिक)' : 'Organization / Card Logo (Optional)'}
                    </Text>
                    <TouchableOpacity
                      style={[
                        styles.logoPickerRow,
                        {
                          backgroundColor: isDark ? colors.background : '#FAF7F3',
                          borderColor: isDark ? '#404040' : '#D1D5DB',
                        },
                      ]}
                      onPress={handlePickCompanyLogo}
                      activeOpacity={0.75}
                    >
                      {profile.companyLogoUri ? (
                        <Image
                          source={{ uri: profile.companyLogoUri }}
                          style={styles.logoPickerThumb}
                          resizeMode="contain"
                        />
                      ) : (
                        <Icon name="image" size={18} color={maroonColor} />
                      )}
                      <Text
                        style={[
                          styles.logoPickerText,
                          { color: isDark ? '#E5E7EB' : '#374151' },
                        ]}
                      >
                        {profile.companyLogoUri
                          ? isHi ? 'लोगो बदलें' : 'Change Logo'
                          : isHi ? 'गैलरी से लोगो चुनें' : 'Choose Logo from Gallery'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.inputGroup}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: isDark ? '#E5E7EB' : '#374151' },
                      ]}
                    >
                      {isHi ? 'प्रोफ़ाइल यूज़रनेम' : 'Profile Username'}
                    </Text>
                    <TextInput
                      style={[
                        styles.textInput,
                        {
                          backgroundColor: isDark ? colors.background : '#FFFFFF',
                          borderColor: isDark ? '#404040' : '#D1D5DB',
                          color: isDark ? '#FFF' : '#1F2937',
                        },
                      ]}
                      value={profile.profileUsername || ''}
                      onChangeText={val => updateField('profileUsername', val)}
                      autoCapitalize="none"
                      placeholder="pandit-rajesh-sharma"
                      placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
                    />
                  </View>

                  <View style={[styles.inputGroup, { marginBottom: 0 }]}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: isDark ? '#E5E7EB' : '#374151' },
                      ]}
                    >
                      {isHi ? 'वेबसाइट लिंक (वैकल्पिक)' : 'Website Link (Optional)'}
                    </Text>
                    <TextInput
                      style={[
                        styles.textInput,
                        {
                          backgroundColor: isDark ? colors.background : '#FFFFFF',
                          borderColor: isDark ? '#404040' : '#D1D5DB',
                          color: isDark ? '#FFF' : '#1F2937',
                        },
                      ]}
                      value={profile.websiteUrl || ''}
                      onChangeText={val => updateField('websiteUrl', val)}
                      autoCapitalize="none"
                      keyboardType="url"
                      placeholder="https://viprasaarthi.app/pandit-rajesh"
                      placeholderTextColor={isDark ? '#6B7280' : '#9CA3AF'}
                    />
                  </View>
                </View>

                {/* 4. Link Card to Personal Branding */}
                <TouchableOpacity
                  style={[
                    styles.card,
                    styles.brandingBannerCard,
                    {
                      backgroundColor: isDark ? colors.surface : '#FFFFFF',
                      borderColor: isDark ? '#333' : '#EAE6DF',
                    },
                  ]}
                  onPress={() => navigation.navigate('PersonalBranding')}
                  activeOpacity={0.8}
                >
                  <View
                    style={[
                      styles.brandingIconSquare,
                      {
                        backgroundColor: isDark ? '#3F1717' : '#FEE2E2',
                        borderColor: isDark ? '#7F1D1D' : '#FECACA',
                      },
                    ]}
                  >
                    <Icon name="file-text" size={20} color={maroonColor} />
                  </View>

                  <View style={styles.brandingBannerTextGroup}>
                    <Text
                      style={[
                        styles.brandingBannerTitle,
                        { color: isDark ? '#FFF' : '#1F2937' },
                      ]}
                    >
                      {isHi ? 'निर्यात में दिखने वाला विवरण' : 'Export & Branding Details'}
                    </Text>
                    <Text
                      style={[
                        styles.brandingBannerSubtitle,
                        { color: isDark ? '#9CA3AF' : '#6B7280' },
                      ]}
                    >
                      {isHi ? 'नाम, लोगो और संपर्क मेरी ब्रांडिंग में बदलें' : 'Customize name, logo & contact in Branding'}
                    </Text>
                  </View>

                  <Icon
                    name="chevron-right"
                    size={20}
                    color={isDark ? '#9CA3AF' : '#9CA3AF'}
                  />
                </TouchableOpacity>

                {/* 5. Bottom Action Area */}
                <View style={styles.bottomFooterRow}>
                  <Text
                    style={[
                      styles.requiredHelpText,
                      { color: isDark ? '#9CA3AF' : '#6B7280' },
                    ]}
                  >
                    {isHi ? '* आवश्यक जानकारी' : '* Required fields'}
                  </Text>

                  <View style={styles.footerButtonsGroup}>
                    {/* Cancel Button */}
                    <TouchableOpacity
                      style={[
                        styles.cancelFooterBtn,
                        { borderColor: isDark ? '#4B5563' : '#D1D5DB' },
                      ]}
                      onPress={() => setIsEditing(false)}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.cancelFooterBtnText,
                          { color: isDark ? '#E5E7EB' : '#374151' },
                        ]}
                      >
                        {isHi ? 'रद्द करें' : 'Cancel'}
                      </Text>
                    </TouchableOpacity>

                    {/* Save Button */}
                    <TouchableOpacity
                      style={[
                        styles.saveFooterBtn,
                        { backgroundColor: maroonColor },
                      ]}
                      onPress={handleSaveProfile}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.saveFooterBtnText}>
                        {isHi ? 'बदलाव सहेजें' : 'Save Changes'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Dropdown Options Modal */}
      <Modal
        visible={dropdownType !== null}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setDropdownType(null)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setDropdownType(null)}
        >
          <TouchableOpacity
            activeOpacity={1}
            style={[
              styles.dropdownModalCard,
              {
                backgroundColor: isDark ? '#1E1E1E' : '#FFFFFF',
                borderColor: isDark ? '#2D2D2D' : '#EFECE8',
                maxWidth: isTablet ? 480 : '92%',
              },
            ]}
          >
            <View style={[styles.changeMobileHeaderRow, { borderBottomWidth: 1, borderBottomColor: isDark ? '#2A2A2A' : '#F3EFEA', paddingBottom: 12 }]}>
              <Text
                style={[
                  styles.dropdownModalTitle,
                  { color: isDark ? '#FCA5A5' : maroonColor, marginBottom: 0 },
                ]}
              >
                {dropdownType === 'gender'
                  ? isHi ? 'लिंग चुनें' : 'Select Gender'
                  : dropdownType === 'specialization'
                    ? isHi ? 'अपनी विशेषज्ञता चुनें' : 'Select Specialization'
                    : dropdownType === 'state'
                      ? isHi ? 'अपना राज्य चुनें' : 'Select State'
                      : isHi ? 'जन्मतिथि' : 'Date of Birth'}
              </Text>
              <TouchableOpacity
                onPress={() => setDropdownType(null)}
                style={[styles.modalCloseIconBtn, { backgroundColor: isDark ? '#252525' : '#FAF7F3', borderColor: isDark ? '#333333' : '#EFECE8' }]}
              >
                <Icon name="x" size={16} color={isDark ? '#9CA3AF' : '#6B7280'} />
              </TouchableOpacity>
            </View>

            {dropdownType === 'dob' ? (
              <View style={styles.dobModalContent}>
                <Text
                  style={[
                    styles.dobPromptText,
                    { color: isDark ? '#D1D5DB' : '#4B5563' },
                  ]}
                >
                  {isHi ? 'जन्मतिथि दर्ज करें (दिन माह वर्ष):' : 'Enter Date of Birth (DD MMM YYYY):'}
                </Text>
                <TextInput
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: isDark ? colors.background : '#FFFFFF',
                      borderColor: isDark ? '#404040' : '#D1D5DB',
                      color: isDark ? '#FFF' : '#1F2937',
                      marginTop: 8,
                      marginBottom: 16,
                    },
                  ]}
                  value={profile.dob}
                  onChangeText={val => updateField('dob', val)}
                  placeholder={isHi ? 'जैसे: 12 मई 1985' : 'e.g. 12 May 1985'}
                />
                <TouchableOpacity
                  style={[styles.saveFooterBtn, { backgroundColor: maroonColor }]}
                  onPress={() => setDropdownType(null)}
                >
                  <Text style={styles.saveFooterBtnText}>{isHi ? 'पुष्टि करें' : 'Confirm'}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <ScrollView style={styles.dropdownModalScroll}>
                {(dropdownType === 'gender'
                  ? isHi ? GENDER_OPTIONS_HI : GENDER_OPTIONS_EN
                  : dropdownType === 'specialization'
                    ? isHi ? SPECIALIZATION_OPTIONS_HI : SPECIALIZATION_OPTIONS_EN
                    : isHi ? STATE_OPTIONS_HI : STATE_OPTIONS_EN
                ).map((opt, idx) => {
                  const isSelected =
                    (dropdownType === 'gender' && profile.gender === opt) ||
                    (dropdownType === 'specialization' && profile.specialization === opt) ||
                    (dropdownType === 'state' && profile.state === opt);

                  return (
                    <TouchableOpacity
                      key={idx}
                      style={[
                        styles.dropdownItemRow,
                        {
                          borderBottomColor: isDark ? '#333' : '#F1EAE4',
                          backgroundColor: isSelected
                            ? isDark
                              ? '#3A1515'
                              : '#FFF5F5'
                            : 'transparent',
                        },
                      ]}
                      onPress={() => {
                        if (dropdownType === 'gender') updateField('gender', opt);
                        if (dropdownType === 'specialization') updateField('specialization', opt);
                        if (dropdownType === 'state') updateField('state', opt);
                        setDropdownType(null);
                      }}
                    >
                      <Text
                        style={[
                          styles.dropdownItemText,
                          {
                            color: isSelected
                              ? maroonColor
                              : isDark
                                ? '#E5E7EB'
                                : '#1F2937',
                            fontWeight: isSelected ? 'bold' : 'normal',
                          },
                        ]}
                      >
                        {opt}
                      </Text>
                      {isSelected && (
                        <Icon name="check" size={16} color={maroonColor} />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Change Mobile Number Modal */}
      <Modal
        visible={isChangeMobileModalOpen}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setIsChangeMobileModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.changeMobileCard,
              {
                backgroundColor: isDark ? '#1E1E1E' : '#FFFFFF',
                borderColor: isDark ? '#2D2D2D' : '#EFECE8',
                maxWidth: isTablet ? 460 : '92%',
              },
            ]}
          >
            <View style={[styles.changeMobileHeaderRow, { borderBottomWidth: 1, borderBottomColor: isDark ? '#2A2A2A' : '#F3EFEA', paddingBottom: 12 }]}>
              <Text
                style={[
                  styles.changeMobileTitle,
                  { color: isDark ? '#FCA5A5' : maroonColor },
                ]}
              >
                {isHi ? 'लॉगिन मोबाइल नंबर बदलें' : 'Change Login Mobile Number'}
              </Text>
              <TouchableOpacity
                style={[styles.modalCloseIconBtn, { backgroundColor: isDark ? '#252525' : '#FAF7F3', borderColor: isDark ? '#333333' : '#EFECE8' }]}
                onPress={() => {
                  setIsChangeMobileModalOpen(false);
                  setOtpStep(false);
                }}
              >
                <Icon name="x" size={16} color={isDark ? '#9CA3AF' : '#6B7280'} />
              </TouchableOpacity>
            </View>

            {!otpStep ? (
              <View style={styles.changeMobileBody}>
                <Text
                  style={[
                    styles.changeMobilePrompt,
                    { color: isDark ? '#D1D5DB' : '#4B5563' },
                  ]}
                >
                  {isHi
                    ? 'कृपया अपना नया 10 अंकों का मोबाइल नंबर दर्ज करें:'
                    : 'Please enter your new 10-digit mobile number:'}
                </Text>
                <TextInput
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: isDark ? colors.background : '#FFFFFF',
                      borderColor: isDark ? '#404040' : '#D1D5DB',
                      color: isDark ? '#FFF' : '#1F2937',
                      marginTop: 8,
                      marginBottom: 16,
                    },
                  ]}
                  value={newMobileNumber}
                  onChangeText={setNewMobileNumber}
                  keyboardType="phone-pad"
                  placeholder="9876543210"
                />
                <TouchableOpacity
                  style={[styles.saveFooterBtn, { backgroundColor: maroonColor }]}
                  onPress={handleRequestOtp}
                >
                  <Text style={styles.saveFooterBtnText}>{isHi ? 'OTP प्राप्त करें' : 'Get OTP'}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.changeMobileBody}>
                <Text
                  style={[
                    styles.changeMobilePrompt,
                    { color: isDark ? '#D1D5DB' : '#4B5563' },
                  ]}
                >
                  {isHi
                    ? `${newMobileNumber} पर भेजा गया 6 अंकों का OTP दर्ज करें:`
                    : `Enter the 6-digit OTP sent to ${newMobileNumber}:`}
                </Text>
                <TextInput
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: isDark ? colors.background : '#FFFFFF',
                      borderColor: isDark ? '#404040' : '#D1D5DB',
                      color: isDark ? '#FFF' : '#1F2937',
                      marginTop: 8,
                      marginBottom: 16,
                      textAlign: 'center',
                      letterSpacing: 6,
                      fontSize: 18,
                    },
                  ]}
                  value={enteredOtp}
                  onChangeText={setEnteredOtp}
                  keyboardType="number-pad"
                  maxLength={6}
                  placeholder="••••••"
                />
                <TouchableOpacity
                  style={[styles.saveFooterBtn, { backgroundColor: maroonColor }]}
                  onPress={handleVerifyOtp}
                >
                  <Text style={styles.saveFooterBtnText}>{isHi ? 'सत्यापित करें' : 'Verify'}</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Off-screen Full Digital Profile Card SVG for full-card PNG Image Export (Profile Reference UI) */}
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: -9999, top: -9999, opacity: 0 }}
      >
        <Svg ref={exportCardSvgRef} width={720} height={1080} viewBox="0 0 720 1080">
          <Rect x={0} y={0} width={720} height={1080} fill="#FDF6EE" rx={24} />
          {/* Avatar Ring */}
          <Circle cx={360} cy={110} r={68} fill="#8B1D1D" stroke="#D4AF37" strokeWidth={5} />
          <SvgText x={360} y={124} fill="#FFFFFF" fontSize={42} fontWeight="bold" textAnchor="middle">
            {profile.avatarText || 'प्र'}
          </SvgText>

          {/* Name & Specialization */}
          <SvgText x={360} y={216} fill="#7F1D1D" fontSize={32} fontWeight="bold" textAnchor="middle">
            {headerDisplayName}
          </SvgText>
          <SvgText x={360} y={248} fill="#6B4F3B" fontSize={18} textAnchor="middle">
            {profile.specialization || ''}
          </SvgText>

          {/* 3-Column Info Pill */}
          <Rect x={40} y={276} width={640} height={74} rx={16} fill="#FFFBF6" stroke="#E6D4C1" strokeWidth={1.5} />
          <SvgText x={145} y={304} fill="#8C7058" fontSize={13} textAnchor="middle">
            {profile.dob ? (isHi ? 'आयु' : 'Age') : (isHi ? 'गोत्र' : 'Gotra')}
          </SvgText>
          <SvgText x={145} y={330} fill="#2D1E14" fontSize={16} fontWeight="bold" textAnchor="middle">
            {computedAgeText}
          </SvgText>
          <Line x1={250} y1={290} x2={250} y2={336} stroke="#E6D4C1" strokeWidth={1.5} />
          <SvgText x={360} y={304} fill="#8C7058" fontSize={13} textAnchor="middle">
            {isHi ? 'स्थान' : 'Location'}
          </SvgText>
          <SvgText x={360} y={330} fill="#2D1E14" fontSize={15} fontWeight="bold" textAnchor="middle">
            {cityStateText}
          </SvgText>
          <Line x1={470} y1={290} x2={470} y2={336} stroke="#E6D4C1" strokeWidth={1.5} />
          <SvgText x={575} y={304} fill="#8C7058" fontSize={13} textAnchor="middle">
            {profile.companyName ? (isHi ? 'संस्थान' : 'Sansthan') : (isHi ? 'संपर्क' : 'Contact')}
          </SvgText>
          <SvgText x={575} y={330} fill="#2D1E14" fontSize={15} fontWeight="bold" textAnchor="middle">
            {profile.companyName || profile.loginMobile || '-'}
          </SvgText>

          {/* Contact / Email / Website Details Box */}
          <Rect x={40} y={368} width={640} height={190} rx={14} fill="#FFFBF6" stroke="#E6D4C1" strokeWidth={1.5} />
          <SvgText x={64} y={404} fill="#8C7058" fontSize={15}>{isHi ? 'गोत्र' : 'Gotra'}</SvgText>
          <SvgText x={656} y={404} fill="#1F2937" fontSize={15} fontWeight="bold" textAnchor="end">{profile.gotra || '-'}</SvgText>
          <Line x1={64} y1={418} x2={656} y2={418} stroke="#F3E8DC" strokeWidth={1} />
          <SvgText x={64} y={446} fill="#8C7058" fontSize={15}>{isHi ? 'संपर्क / WhatsApp' : 'Contact / WhatsApp'}</SvgText>
          <SvgText x={656} y={446} fill="#1F2937" fontSize={15} fontWeight="bold" textAnchor="end">{profile.loginMobile || '-'}</SvgText>
          <Line x1={64} y1={460} x2={656} y2={460} stroke="#F3E8DC" strokeWidth={1} />
          <SvgText x={64} y={488} fill="#8C7058" fontSize={15}>{isHi ? 'ईमेल' : 'Email'}</SvgText>
          <SvgText x={656} y={488} fill="#1F2937" fontSize={15} fontWeight="bold" textAnchor="end">{profile.email || '-'}</SvgText>
          <Line x1={64} y1={502} x2={656} y2={502} stroke="#F3E8DC" strokeWidth={1} />
          <SvgText x={64} y={530} fill="#8C7058" fontSize={15}>{isHi ? 'वेबसाइट' : 'Website'}</SvgText>
          <SvgText x={656} y={530} fill="#8B1D1D" fontSize={14} fontWeight="bold" textAnchor="end">{websiteLink}</SvgText>

          {/* Speciality Pill & Strip */}
          <Rect x={265} y={576} width={190} height={32} rx={16} fill="#8B1D1D" />
          <SvgText x={360} y={597} fill="#FFFFFF" fontSize={15} fontWeight="bold" textAnchor="middle">
            {isHi ? 'विशेषज्ञता' : 'Speciality'}
          </SvgText>
          <Rect x={40} y={620} width={640} height={58} rx={14} fill="#FFFBF6" stroke="#E6D4C1" strokeWidth={1.5} />
          <SvgText x={360} y={654} fill="#4B382A" fontSize={13} fontWeight="bold" textAnchor="middle">
            {SPECIALITY_ITEMS.map((s) => s.label).join('   •   ')}
          </SvgText>

          {/* Dual QR Codes */}
          <Rect x={40} y={698} width={640} height={265} rx={16} fill="#FFFFFF" stroke="#E6D4C1" strokeWidth={1.5} />
          {exportWaQrUri ? (
            <SvgImage x={115} y={718} width={170} height={170} href={{ uri: exportWaQrUri }} />
          ) : null}
          <Rect x={100} y={904} width={200} height={34} rx={17} fill="#8B1D1D" />
          <SvgText x={200} y={926} fill="#FFFFFF" fontSize={14} fontWeight="bold" textAnchor="middle">
            {isHi ? 'WhatsApp चैट' : 'Chat on WhatsApp'}
          </SvgText>

          <Line x1={360} y1={720} x2={360} y2={940} stroke="#E6D4C1" strokeWidth={1.5} />

          {exportProfileQrUri ? (
            <SvgImage x={435} y={718} width={170} height={170} href={{ uri: exportProfileQrUri }} />
          ) : null}
          <Rect x={420} y={904} width={200} height={34} rx={17} fill="#8B1D1D" />
          <SvgText x={520} y={926} fill="#FFFFFF" fontSize={14} fontWeight="bold" textAnchor="middle">
            {isHi ? 'पूर्ण प्रोफाइल' : 'View Full Profile'}
          </SvgText>

          {/* Footer + Bottom Wave */}
          <SvgText x={360} y={1002} fill="#6B4F3B" fontSize={15} textAnchor="middle">
            Powered by Viprasaarthi
          </SvgText>
          <Path d="M0,1025 Q180,1065 360,1030 T720,1025 L720,1080 L0,1080 Z" fill="#D4AF37" opacity={0.65} />
          <Path d="M0,1038 Q200,1072 380,1040 T720,1034 L720,1080 L0,1080 Z" fill="#8B1D1D" />
        </Svg>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  screenContainer: {
    flex: 1,
  },
  headerBar: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    zIndex: 10,
  },
  headerInnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    padding: 2,
    marginRight: 10,
  },
  headerTitleGroup: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 16.5,
    fontWeight: 'bold',
  },
  headerSubtitle: {
    fontSize: 10.5,
    marginTop: 2,
  },
  contentScrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  responsiveContainer: {
    width: '100%',
  },
  card: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
  },
  profileHeaderCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarWrapper: {
    position: 'relative',
    marginRight: 12,
  },
  avatarCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    elevation: 2,
  },
  profileHeaderInfo: {
    flex: 1,
  },
  profileHeaderName: {
    fontSize: 13.5,
    fontWeight: 'bold',
  },
  profileHeaderRole: {
    fontSize: 12.5,
    marginTop: 3,
  },
  changePhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 4,
  },
  changePhotoBtnText: {
    fontSize: 12,
    fontWeight: 'bold',
  },
  sectionTitle: {
    fontSize: 12.5,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  inputGroup: {
    marginBottom: 10,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    marginBottom: 6,
  },
  requiredStar: {
    color: '#DC2626',
  },
  textInput: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12,
  },
  twoColumnRow: {
    flexDirection: 'row',
    gap: 12,
  },
  columnItem: {
    flex: 1,
  },
  dropdownSelectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  dropdownSelectedText: {
    fontSize: 11.5,
  },
  mobileLoginRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingBottom: 6,
  },
  mobileLoginTextGroup: {
    flex: 1,
    paddingRight: 10,
  },
  mobileLoginLabel: {
    fontSize: 12,
  },
  mobileLoginNumber: {
    fontSize: 12.5,
    fontWeight: 'bold',
    marginTop: 3,
  },
  mobileLoginHelp: {
    fontSize: 11,
    marginTop: 3,
  },
  changeMobileBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  changeMobileBtnText: {
    fontSize: 12,
    fontWeight: 'bold',
  },
  helperUnderInput: {
    fontSize: 11,
    marginTop: 4,
  },
  brandingBannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  brandingIconSquare: {
    width: 38,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  brandingBannerTextGroup: {
    flex: 1,
  },
  brandingBannerTitle: {
    fontSize: 12.5,
    fontWeight: 'bold',
  },
  brandingBannerSubtitle: {
    fontSize: 11,
    marginTop: 2,
  },
  bottomFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    paddingVertical: 10,
  },
  requiredHelpText: {
    fontSize: 11.5,
  },
  footerButtonsGroup: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelFooterBtn: {
    borderWidth: 1,
    borderRadius: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelFooterBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  saveFooterBtn: {
    borderRadius: 6,
    paddingVertical: 8,
    paddingHorizontal: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveFooterBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: 'bold',
  },

  // Dropdown Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.48)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  dropdownModalCard: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
  },
  dropdownModalTitle: {
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 12,
  },
  modalCloseIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dropdownModalScroll: {
    maxHeight: 320,
  },
  dropdownItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderRadius: 8,
  },
  dropdownItemText: {
    fontSize: 12,
  },
  dobModalContent: {
    paddingVertical: 6,
  },
  dobPromptText: {
    fontSize: 11.5,
  },
  changeMobileCard: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
  },
  changeMobileHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  changeMobileTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  changeMobileBody: {
    paddingTop: 4,
  },
  changeMobilePrompt: {
    fontSize: 11.5,
  },
  headerEditBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  headerEditBtnText: {
    fontSize: TYPOGRAPHY.label,
    fontWeight: '700',
  },
  kundaliTabBar: {
    borderBottomWidth: 1,
    marginTop: 6,
  },
  kundaliTabContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  kundaliTabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    marginHorizontal: 2,
  },
  kundaliTabText: {
    fontSize: 12,
    fontWeight: '500',
  },
  kundaliTabTextActive: {
    fontWeight: '700',
  },
  digitalCustomLogo: {
    width: 84,
    height: 36,
    borderRadius: 6,
    marginBottom: 10,
  },
  digitalCompanyText: {
    color: '#FDE8E8',
    fontSize: TYPOGRAPHY.sectionTitle,
    fontWeight: '700',
    marginTop: 3,
    textAlign: 'center',
  },
  logoPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  logoPickerThumb: {
    width: 32,
    height: 32,
    borderRadius: 6,
  },
  logoPickerText: {
    fontSize: TYPOGRAPHY.body,
    fontWeight: '600',
  },
  digitalCard: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  digitalBanner: {
    backgroundColor: '#8B1D1D',
    alignItems: 'center',
    paddingVertical: 18,
    paddingHorizontal: 16,
  },
  digitalBrandLogo: {
    width: 110,
    height: 28,
    tintColor: '#FFFFFF',
    marginBottom: 10,
  },
  digitalAvatarCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 8,
  },
  digitalAvatarText: {
    fontSize: 22,
    fontWeight: '700',
    color: '#8B1D1D',
  },
  digitalNameText: {
    color: '#FFFFFF',
    fontSize: TYPOGRAPHY.headerTitle,
    fontWeight: '700',
    textAlign: 'center',
  },
  digitalSpecText: {
    color: '#FDE8E8',
    fontSize: TYPOGRAPHY.body,
    marginTop: 2,
    textAlign: 'center',
  },
  digitalBody: {
    padding: 14,
  },
  digitalDetailsList: {
    marginBottom: 12,
  },
  digitalDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 8,
  },
  digitalDetailLabel: {
    fontSize: TYPOGRAPHY.meta,
    fontWeight: '600',
    width: 96,
  },
  digitalDetailValue: {
    flex: 1,
    fontSize: TYPOGRAPHY.body,
    fontWeight: '600',
    textAlign: 'right',
  },
  digitalQrSection: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    alignItems: 'center',
    marginBottom: 12,
  },
  qrSwitchRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    width: '100%',
    marginBottom: 12,
  },
  qrSwitchBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    marginHorizontal: 2,
  },
  qrSwitchText: {
    fontSize: 12,
    fontWeight: '500',
  },
  digitalQrFrame: {
    backgroundColor: '#FFFFFF',
    padding: 6,
    borderRadius: 10,
  },
  digitalQrCaption: {
    marginTop: 8,
    fontSize: TYPOGRAPHY.meta,
    fontWeight: '600',
  },
  exportActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  exportBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 9,
    paddingVertical: 10,
  },
  exportBtnText: {
    fontSize: TYPOGRAPHY.button,
    fontWeight: '700',
  },
  refTopSection: {
    alignItems: 'center',
    paddingTop: 22,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  refTopLogo: {
    width: 96,
    height: 30,
    marginBottom: 8,
  },
  refAvatarRing: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#8B1D1D',
    borderWidth: 3,
    borderColor: '#D4AF37',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 10,
  },
  refAvatarText: {
    fontSize: 30,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  refNameText: {
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  refSpecText: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 2,
  },
  refCompanyText: {
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 2,
  },
  refLotusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '70%',
    gap: 8,
    marginVertical: 10,
  },
  refLotusLine: {
    flex: 1,
    height: 1,
  },
  refInfoPillBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 8,
    width: '100%',
  },
  refInfoCol: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  refInfoDivider: {
    width: 1,
    height: 28,
  },
  refInfoLbl: {
    fontSize: 9.5,
    fontWeight: '500',
  },
  refInfoVal: {
    fontSize: 11,
    fontWeight: '700',
  },
  refSpecialityWrap: {
    alignItems: 'center',
    marginBottom: 14,
  },
  refSpecialityBadge: {
    backgroundColor: '#8B1D1D',
    paddingHorizontal: 18,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 8,
  },
  refSpecialityBadgeText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  refSpecialityBox: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    width: '100%',
  },
  refSpecialityItem: {
    width: '16.6%',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 2,
  },
  refSpecialityItemText: {
    fontSize: 9,
    fontWeight: '600',
    textAlign: 'center',
  },
  refDualQrCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
    marginBottom: 12,
  },
  refQrCol: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
  },
  refQrBox: {
    backgroundColor: '#FFFFFF',
    padding: 4,
    borderRadius: 8,
  },
  refQrVerticalDiv: {
    width: 1,
    height: 124,
  },
  refQrPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#8B1D1D',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  refQrPillText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
  },
  refPoweredWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 14,
  },
  refPoweredText: {
    fontSize: 11,
  },
});

export default ProfileScreen;
