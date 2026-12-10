import React from "react";
import { View, StyleSheet } from "react-native";
import Svg, { Path, Circle, Ellipse, Rect, Line, G } from "react-native-svg";

export default function ChatWallpaperSvg() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 360 720" preserveAspectRatio="xMidYMid slice">
        <G stroke="#1E293B" strokeWidth="1.4" fill="none" opacity="0.55">
          {/* Atom */}
          <G transform="translate(36, 54) rotate(-12)">
            <Circle cx="20" cy="20" r="3" fill="#1E293B" />
            <Ellipse cx="20" cy="20" rx="18" ry="7" />
            <Ellipse cx="20" cy="20" rx="18" ry="7" transform="rotate(60 20 20)" />
            <Ellipse cx="20" cy="20" rx="18" ry="7" transform="rotate(120 20 20)" />
          </G>
          {/* Lab Flask */}
          <G transform="translate(260, 80) rotate(14)">
            <Path d="M14 4 L22 4 M16 4 L16 14 L6 32 Q5 35 8 35 L28 35 Q31 35 30 32 L20 14 L20 4" />
            <Line x1="10" y1="26" x2="26" y2="26" />
          </G>
          {/* Open Book */}
          <G transform="translate(150, 175) rotate(-8)">
            <Path d="M4 10 Q14 6 22 12 Q30 6 40 10 L40 32 Q30 28 22 34 Q14 28 4 32 Z" />
            <Line x1="22" y1="12" x2="22" y2="34" />
          </G>
          {/* Planet */}
          <G transform="translate(42, 290) rotate(18)">
            <Circle cx="20" cy="20" r="10" />
            <Ellipse cx="20" cy="20" rx="22" ry="6" />
          </G>
          {/* DNA Helix */}
          <G transform="translate(275, 290) rotate(-15)">
            <Path d="M6 2 C24 12, 24 24, 6 34 C24 44, 24 56, 6 66" />
            <Path d="M24 2 C6 12, 6 24, 24 34 C6 44, 6 56, 24 66" />
            <Line x1="10" y1="12" x2="20" y2="12" />
            <Line x1="10" y1="34" x2="20" y2="34" />
            <Line x1="10" y1="56" x2="20" y2="56" />
          </G>
          {/* Light Bulb */}
          <G transform="translate(155, 415) rotate(8)">
            <Path d="M18 6 A11 11 0 1 0 24 25 L24 30 L12 30 L12 25 A11 11 0 0 0 18 6" />
            <Line x1="14" y1="34" x2="22" y2="34" />
          </G>
          {/* Microscope / Compass */}
          <G transform="translate(50, 540) rotate(-10)">
            <Rect x="10" y="6" width="8" height="16" rx="2" />
            <Path d="M18 14 Q28 20 24 32 L8 32" />
            <Line x1="6" y1="36" x2="28" y2="36" />
          </G>
          {/* Atom 2 */}
          <G transform="translate(265, 560) rotate(22)">
            <Circle cx="20" cy="20" r="3" fill="#1E293B" />
            <Ellipse cx="20" cy="20" rx="18" ry="7" />
            <Ellipse cx="20" cy="20" rx="18" ry="7" transform="rotate(60 20 20)" />
            <Ellipse cx="20" cy="20" rx="18" ry="7" transform="rotate(120 20 20)" />
          </G>
          {/* Open Book 2 */}
          <G transform="translate(148, 635) rotate(-5)">
            <Path d="M4 10 Q14 6 22 12 Q30 6 40 10 L40 32 Q30 28 22 34 Q14 28 4 32 Z" />
            <Line x1="22" y1="12" x2="22" y2="34" />
          </G>
        </G>
      </Svg>
    </View>
  );
}
