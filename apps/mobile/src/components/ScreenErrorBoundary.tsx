import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { Platform, View, Text, StyleSheet, Pressable } from 'react-native';
import * as Sentry from '@sentry/react-native';
import { i18n } from '@vacationist/i18n';
import { colors, colorfulColors, lightColors } from '@vacationist/ui';
import { isWebChunkLoadError, tryRecoverWebChunkError } from '../utils/webChunkRecovery';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  isChunkError: boolean;
}

export class ScreenErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, isChunkError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      isChunkError: Platform.OS === 'web' && isWebChunkLoadError(error),
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    if (Platform.OS === 'web' && isWebChunkLoadError(error)) {
      Sentry.addBreadcrumb({
        category: 'navigation',
        level: 'info',
        message: 'web chunk load failed',
        data: { error: error.message },
      });
      tryRecoverWebChunkError();
      return;
    }

    Sentry.captureException(error, {
      captureContext: { extra: { componentStack: errorInfo.componentStack } },
    });
  }

  handleReset = () => {
    if (Platform.OS === 'web' && this.state.isChunkError && typeof window !== 'undefined') {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false, isChunkError: false });
  };

  render() {
    if (this.state.hasError) {
      const isColorful = colors.primary === colorfulColors.primary;
      const buttonTextColor = isColorful ? colors.surface : lightColors.background;
      const keyPrefix = this.state.isChunkError ? 'chunkLoad' : 'screen';

      return (
        <View style={[styles.container, { backgroundColor: colors.background }]}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>
            {i18n.t(`common:errorBoundary.${keyPrefix}.title`)}
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {i18n.t(`common:errorBoundary.${keyPrefix}.subtitle`)}
          </Text>
          <Pressable style={[styles.button, { backgroundColor: colors.primary }]} onPress={this.handleReset}>
            <Text style={[styles.buttonText, { color: buttonTextColor }]}>
              {i18n.t(`common:errorBoundary.${keyPrefix}.reload`)}
            </Text>
          </Pressable>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    textAlign: 'center',
    marginBottom: 24,
  },
  button: {
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
