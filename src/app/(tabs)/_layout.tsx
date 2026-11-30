import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';

import type { IconName } from '@/ui/kit';
import { useTheme } from '@/ui/theme';

function TabIcon({ name, focused, size }: { name: IconName; focused: boolean; size: number }) {
  const t = useTheme();
  return <Ionicons name={name} size={size} color={focused ? t.accent : t.textDim} />;
}

export default function TabLayout() {
  const t = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.accent,
        tabBarInactiveTintColor: t.textDim,
        tabBarStyle: { backgroundColor: t.surface, borderTopColor: t.border },
        sceneStyle: { backgroundColor: t.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Codes',
          tabBarIcon: (props) => <TabIcon name="shield-checkmark-outline" {...props} />,
        }}
      />
      <Tabs.Screen
        name="generator"
        options={{
          title: 'Generator',
          tabBarIcon: (props) => <TabIcon name="dice-outline" {...props} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: (props) => <TabIcon name="settings-outline" {...props} />,
        }}
      />
    </Tabs>
  );
}
