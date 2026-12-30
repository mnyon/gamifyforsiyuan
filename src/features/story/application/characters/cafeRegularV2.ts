/**
 * Production portrait for the window regular. Each matrix lives in the
 * matching cafeRegularV2 part file. Palette and placements stay shared.
 */
import type { PixelCharacter } from '../../domain/PixelCharacter.js';
import { portraitParts } from './cafeRegularV2/portrait.js';
import { faceQuietParts } from './cafeRegularV2/face-quiet.js';
import { faceSmilingParts } from './cafeRegularV2/face-smiling.js';
import { faceLookingParts } from './cafeRegularV2/face-looking.js';
import { faceLookingRoomParts } from './cafeRegularV2/face-looking-room.js';
import { faceSurprisedParts } from './cafeRegularV2/face-surprised.js';
import { faceShyBlushParts } from './cafeRegularV2/face-shy-blush.js';
import { faceBlinkParts } from './cafeRegularV2/face-blink.js';
import { avatarParts } from './cafeRegularV2/avatar.js';

export const cafeRegularV2: PixelCharacter = {
  id: 'cafe-regular',
  name: '少女',
  palette: {
    tone00: '#451b25',
    tone01: '#6e213a',
    tone02: '#2b372d',
    tone03: '#852b45',
    tone04: '#2d4735',
    tone05: '#494139',
    tone06: '#99334e',
    tone07: '#794045',
    tone08: '#3c5c42',
    tone09: '#5d5445',
    tone10: '#9d4054',
    tone11: '#ad3d57',
    tone12: '#496a4a',
    tone13: '#bf455f',
    tone14: '#8b5754',
    tone15: '#ab5160',
    tone16: '#ba4e63',
    tone17: '#6b684e',
    tone18: '#cc5169',
    tone19: '#567e58',
    tone20: '#9f695e',
    tone21: '#c25e6c',
    tone22: '#80794a',
    tone23: '#d85e72',
    tone24: '#b76a70',
    tone25: '#827c67',
    tone26: '#cf6c77',
    tone27: '#699065',
    tone28: '#bb7b4b',
    tone29: '#968750',
    tone30: '#e1707d',
    tone31: '#c77a7d',
    tone32: '#ad8c80',
    tone33: '#dc7e82',
    tone34: '#809c73',
    tone35: '#eb7f88',
    tone36: '#b79455',
    tone37: '#d18f8a',
    tone38: '#e48d8e',
    tone39: '#aca264',
    tone40: '#f48d91',
    tone41: '#d3a368',
    tone42: '#93b485',
    tone43: '#c8a398',
    tone44: '#f49a9a',
    tone45: '#e2a39a',
    tone46: '#adc77d',
    tone47: '#f8ada4',
    tone48: '#e5b6a6',
    tone49: '#fabeb1',
    tone50: '#d6d386',
    tone51: '#f0c7b3',
    tone52: '#fbcdbb',
    tone53: '#f8d8c4',
    tone54: '#ede59f',
    tone55: '#fbe3cd',
  },
  parts: {
    ...portraitParts,
    ...faceQuietParts,
    ...faceSmilingParts,
    ...faceLookingParts,
    ...faceLookingRoomParts,
    ...faceSurprisedParts,
    ...faceShyBlushParts,
    ...faceBlinkParts,
    ...avatarParts,
  },
  poses: {
    bust: {
      width: 192,
      height: 208,
      layers: [
        { slot: 'portrait', part: 'portrait', x: 0, y: 0, motion: 'breath' },
        { slot: 'face', part: 'face-quiet', x: 60, y: 50, motion: 'breath' },
      ],
    },
  },
  expressions: {
    quiet: { overrides: { face: 'face-quiet' }, blink: { slot: 'face', part: 'face-blink' } },
    smiling: { overrides: { face: 'face-smiling' } },
    looking: { overrides: { face: 'face-looking' }, blink: { slot: 'face', part: 'face-blink' } },
    'looking-room': {
      overrides: { face: 'face-looking-room' },
      blink: { slot: 'face', part: 'face-blink' },
    },
    surprised: {
      overrides: { face: 'face-surprised' },
      blink: { slot: 'face', part: 'face-blink' },
    },
    'shy-blush': {
      overrides: { face: 'face-shy-blush' },
      blink: { slot: 'face', part: 'face-blink' },
    },
  },
  avatar: {
    width: 32,
    height: 32,
    layers: [{ slot: 'avatar', part: 'avatar', x: 0, y: 0 }],
  },
};
