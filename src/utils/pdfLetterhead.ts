import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Sharing from 'expo-sharing';

let isShareInFlight = false;

export async function safeShareFile(
  uri: string,
  options: Sharing.SharingOptions,
): Promise<boolean> {
  if (isShareInFlight) return false;
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) return false;
  isShareInFlight = true;
  try {
    await Sharing.shareAsync(uri, options);
    return true;
  } catch (err: any) {
    const msg = String(err?.message || err || '');
    if (msg.toLowerCase().includes('another share request')) {
      return false;
    }
    throw err;
  } finally {
    setTimeout(() => {
      isShareInFlight = false;
    }, 400);
  }
}

export interface LetterheadProfile {
  name: string;
  initials: string;
  specialization: string;
  ageOrGotraLabel: string;
  ageOrGotraValue: string;
  location: string;
  orgOrExpLabel: string;
  orgOrExpValue: string;
  mobile: string;
  email: string;
  avatarUri?: string;
}

const computeInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return (parts[0] || 'VP').slice(0, 2).toUpperCase();
};

const computeAgeLabel = (dob?: string, isHi?: boolean): string => {
  if (!dob?.trim()) return '';
  const yearMatch = dob.match(/\b(19\d{2}|20\d{2})\b/);
  if (!yearMatch) return dob.trim();
  const year = parseInt(yearMatch[1], 10);
  const age = new Date().getFullYear() - year;
  if (age > 0 && age < 120) {
    return isHi ? `${age} वर्ष` : `${age} Years`;
  }
  return dob.trim();
};

export async function loadLetterheadProfile(
  isHi: boolean,
  explicitUserId?: string,
): Promise<LetterheadProfile> {
  let profileData: Record<string, any> = {};
  let authUser: Record<string, any> = {};
  let brandingData: Record<string, any> = {};

  try {
    const storedUserId = explicitUserId || (await AsyncStorage.getItem('user_id')) || '';
    const keysToTry = storedUserId
      ? [`@user_profile_data_${storedUserId}`, '@user_profile_data']
      : ['@user_profile_data'];

    for (const key of keysToTry) {
      const raw = await AsyncStorage.getItem(key);
      if (raw) {
        profileData = JSON.parse(raw);
        break;
      }
    }

    const rawAuth = await AsyncStorage.getItem('auth_user');
    if (rawAuth) {
      authUser = JSON.parse(rawAuth);
    }

    const rawBranding = await AsyncStorage.getItem('@personal_branding');
    if (rawBranding) {
      brandingData = JSON.parse(rawBranding);
    }
  } catch {
    // Fallback cleanly to defaults
  }

  const prefix = profileData.prefix ? `${profileData.prefix} ` : '';
  const fullName =
    `${prefix}${profileData.fullName || authUser.fullName || authUser.displayName || brandingData.name || ''}`.trim() ||
    (isHi ? 'पंडित जी' : 'Pandit Ji');

  const specialization =
    profileData.specialization ||
    brandingData.title ||
    (isHi ? 'वैदिक कर्मकांड एवं ज्योतिष विशेषज्ञ' : 'Vedic & Sanskrit Ritual Specialist');

  const ageStr = computeAgeLabel(profileData.dob, isHi);
  const ageOrGotraLabel = ageStr
    ? isHi ? 'आयु' : 'Age'
    : isHi ? 'गोत्र' : 'Gotra';
  const ageOrGotraValue = ageStr || profileData.gotra || (isHi ? 'विप्र' : 'Vedic');

  const location =
    [profileData.city, profileData.state].filter(Boolean).join(', ') ||
    profileData.address ||
    brandingData.city ||
    (isHi ? 'भारत' : 'India');

  const orgOrExpLabel = profileData.companyName
    ? isHi ? 'संस्थान' : 'Sansthan'
    : isHi ? 'अनुभव' : 'Experience';
  const orgOrExpValue =
    profileData.companyName ||
    brandingData.experience ||
    (isHi ? 'वैदिक सेवा' : 'Vedic Service');

  const mobile =
    profileData.loginMobile ||
    authUser.mobileNumber ||
    brandingData.phone ||
    '';

  const email = profileData.email || authUser.email || '';
  const avatarUri = profileData.avatarUri || brandingData.logoUri || '';

  return {
    name: fullName,
    initials: computeInitials(fullName),
    specialization,
    ageOrGotraLabel,
    ageOrGotraValue,
    location,
    orgOrExpLabel,
    orgOrExpValue,
    mobile,
    email,
    avatarUri,
  };
}

const LOTUS_SVG = `<svg width="20" height="14" viewBox="0 0 24 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 2C10.5 5.5 9.5 8.5 12 12C14.5 8.5 13.5 5.5 12 2Z" stroke="#9A5B25" stroke-width="1.4" fill="#FDE8D7"/><path d="M12 12C8.5 11.2 6 8.5 5 5.2C8.2 5.6 10.6 7.8 12 12Z" stroke="#9A5B25" stroke-width="1.3" fill="#FFF4E8"/><path d="M12 12C15.5 11.2 18 8.5 19 5.2C15.8 5.6 13.4 7.8 12 12Z" stroke="#9A5B25" stroke-width="1.3" fill="#FFF4E8"/><path d="M12 12.5C7.5 12.5 4.2 11 2 8.5C5 8.2 8.5 9.6 12 12.5Z" stroke="#9A5B25" stroke-width="1.2"/><path d="M12 12.5C16.5 12.5 19.8 11 22 8.5C19 8.2 15.5 9.6 12 12.5Z" stroke="#9A5B25" stroke-width="1.2"/></svg>`;

export interface LetterheadHtmlOptions {
  bodyContent: string;
  bodyStyles?: string;
  reportTitle?: string;
  isHi?: boolean;
  userId?: string;
}

export async function buildVipraLetterheadHtml({
  bodyContent,
  bodyStyles = '',
  reportTitle,
  isHi = true,
  userId,
}: LetterheadHtmlOptions): Promise<string> {
  const p = await loadLetterheadProfile(isHi, userId);

  const avatarHtml =
    p.avatarUri && (p.avatarUri.startsWith('http') || p.avatarUri.startsWith('data:'))
      ? `<img src="${p.avatarUri}" style="width: 68px; height: 68px; border-radius: 34px; object-fit: cover; border: 2.5px solid #D4AF37;" />`
      : `<div style="width: 68px; height: 68px; border-radius: 34px; background: #8B1D1D; color: #FFFFFF; border: 2.5px solid #D4AF37; display: flex; align-items: center; justify-content: center; font-size: 24px; font-weight: 800;">${p.initials}</div>`;

  const mobilePillHtml = p.mobile
    ? `<div style="background: #8B1D1D; color: #FFFFFF; border-radius: 999px; padding: 5px 12px; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;">
         <span>&#9742;</span>
         <span>${p.mobile}</span>
       </div>`
    : '';

  return `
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
            padding: 0;
            background: #FFFFFF;
            color: #1F2937;
          }
          .letterhead-wrap {
            background: linear-gradient(135deg, #FDF6EE 0%, #F9ECDD 100%);
            padding: 18px 24px 0 24px;
            position: relative;
          }
          .letterhead-top {
            display: flex;
            align-items: center;
            gap: 16px;
            padding-bottom: 12px;
          }
          .lh-avatar {
            flex-shrink: 0;
          }
          .lh-info {
            flex: 1;
            min-width: 0;
          }
          .lh-name {
            margin: 0;
            font-size: 20px;
            font-weight: 800;
            color: #7F1D1D;
            line-height: 1.2;
          }
          .lh-spec {
            margin: 2px 0 6px 0;
            font-size: 11.5px;
            color: #6B4F3B;
            font-weight: 600;
          }
          .lh-lotus-row {
            display: flex;
            align-items: center;
            gap: 8px;
            margin-bottom: 7px;
          }
          .lh-line {
            flex: 1;
            height: 1px;
            background: #DFC7AC;
          }
          .lh-meta-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 10px;
          }
          .lh-meta-items {
            display: flex;
            align-items: center;
            gap: 14px;
            flex-wrap: wrap;
          }
          .lh-meta-item {
            font-size: 10px;
            color: #4B382A;
            line-height: 1.25;
          }
          .lh-meta-label {
            color: #8C7058;
            font-size: 9px;
            display: block;
          }
          .lh-meta-val {
            font-weight: 700;
            color: #2D1E14;
          }
          .lh-wave {
            display: block;
            width: calc(100% + 48px);
            margin-left: -24px;
            height: 22px;
          }
          .report-body {
            padding: 16px 26px 28px 26px;
          }
          .report-title-banner {
            text-align: center;
            margin-bottom: 14px;
            padding-bottom: 8px;
            border-bottom: 1px solid #F1E8DF;
          }
          .report-title-banner h2 {
            margin: 0;
            font-size: 16px;
            color: #8B1D1D;
            font-weight: 800;
          }
          .lh-footer {
            margin-top: 24px;
            padding: 12px 24px 16px 24px;
            background: linear-gradient(180deg, #FFFFFF 0%, #FDF6EE 100%);
            border-top: 1px solid #F3E6D8;
            text-align: center;
          }
          .lh-footer-brand {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            margin-top: 4px;
          }
          .lh-footer-line {
            width: 70px;
            height: 1px;
            background: #DFC7AC;
          }
          .lh-footer-text {
            font-size: 11px;
            color: #6B4F3B;
          }
          .lh-footer-text strong {
            color: #8B1D1D;
            font-style: italic;
          }
          ${bodyStyles}
        </style>
      </head>
      <body>
        <div class="letterhead-wrap">
          <div class="letterhead-top">
            <div class="lh-avatar">${avatarHtml}</div>
            <div class="lh-info">
              <h1 class="lh-name">${p.name}</h1>
              <div class="lh-spec">${p.specialization}</div>
              <div class="lh-lotus-row">
                <div class="lh-line"></div>
                ${LOTUS_SVG}
                <div class="lh-line"></div>
              </div>
              <div class="lh-meta-row">
                <div class="lh-meta-items">
                  <div class="lh-meta-item">
                    <span class="lh-meta-label">${p.ageOrGotraLabel}</span>
                    <span class="lh-meta-val">${p.ageOrGotraValue}</span>
                  </div>
                  <div class="lh-meta-item">
                    <span class="lh-meta-label">${isHi ? 'स्थान' : 'Location'}</span>
                    <span class="lh-meta-val">${p.location}</span>
                  </div>
                  <div class="lh-meta-item">
                    <span class="lh-meta-label">${p.orgOrExpLabel}</span>
                    <span class="lh-meta-val">${p.orgOrExpValue}</span>
                  </div>
                </div>
                ${mobilePillHtml}
              </div>
            </div>
          </div>
          <svg class="lh-wave" viewBox="0 0 800 32" preserveAspectRatio="none">
            <path d="M0,12 Q200,32 400,16 T800,12 L800,32 L0,32 Z" fill="#D4AF37" opacity="0.55" />
            <path d="M0,16 Q220,34 440,18 T800,14 L800,32 L0,32 Z" fill="#8B1D1D" />
            <path d="M0,22 Q240,36 460,22 T800,20 L800,32 L0,32 Z" fill="#FFFFFF" />
          </svg>
        </div>

        <div class="report-body">
          ${reportTitle ? `<div class="report-title-banner"><h2>${reportTitle}</h2></div>` : ''}
          ${bodyContent}
        </div>

        <div class="lh-footer">
          <div>${LOTUS_SVG}</div>
          <div class="lh-footer-brand">
            <div class="lh-footer-line"></div>
            <div class="lh-footer-text">Powered by <strong>Viprasaarthi</strong></div>
            <div class="lh-footer-line"></div>
          </div>
        </div>
      </body>
    </html>
  `;
}
