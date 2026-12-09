import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, ImageProps, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

/**
 * Image that fades in on load — kills the raw pop-in shoppers see on slow
 * networks (the placeholder surface keeps its own background color so the
 * card layout never shifts). Zero new dependencies: core RN Animated.
 */
export function FadeInImage({
  style,
  ...rest
}: Omit<ImageProps, 'source' | 'style'> & {
  source: { uri: string };
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useRef(new Animated.Value(0)).current;
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (loaded) {
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    }
  }, [loaded, opacity]);

  return (
    <View style={[{ overflow: 'hidden' }, style]}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity }]}>
        <Image {...rest} style={StyleSheet.absoluteFill} onLoad={() => setLoaded(true)} />
      </Animated.View>
    </View>
  );
}
