import React, { useState, useEffect } from "react";
import { View, ActivityIndicator } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Home, BookOpen, User } from "lucide-react-native";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import * as Notifications from "expo-notifications";

import { auth, db } from "./src/config/firebase";
import LivePageWrapper, {
  LiveIdeProvider,
  useLiveComponent,
} from "./src/components/LiveCodeTerminal";
import LoginScreen from "./src/screens/LoginScreen";
import HomeScreen from "./src/screens/HomeScreen";
import ChatRoomScreen from "./src/screens/ChatRoomScreen";
import SyllabusScreen from "./src/screens/SyllabusScreen";
import ProfileScreen from "./src/screens/ProfileScreen";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function MainTabs({ currentUser, onLogout }) {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: "#0B111A",
          borderTopColor: "#1E293B",
          height: 62,
          paddingBottom: 8,
        },
        tabBarActiveTintColor: "#0084FF",
        tabBarInactiveTintColor: "#64748B",
      }}
    >
      <Tab.Screen
        name="Home"
        options={{ tabBarIcon: ({ color }) => <Home color={color} size={22} /> }}
      >
        {(props) => (
          <LivePageWrapper
            filePath="src/screens/HomeScreen.js"
            screenProps={{ ...props, currentUser }}
          >
            <HomeScreen {...props} currentUser={currentUser} />
          </LivePageWrapper>
        )}
      </Tab.Screen>

      <Tab.Screen
        name="Syllabus"
        options={{
          tabBarIcon: ({ color }) => <BookOpen color={color} size={22} />,
        }}
      >
        {(props) => (
          <LivePageWrapper
            filePath="src/screens/SyllabusScreen.js"
            screenProps={{ ...props, currentUser }}
          >
            <SyllabusScreen {...props} currentUser={currentUser} />
          </LivePageWrapper>
        )}
      </Tab.Screen>

      <Tab.Screen
        name="Profile"
        options={{ tabBarIcon: ({ color }) => <User color={color} size={22} /> }}
      >
        {(props) => (
          <LivePageWrapper
            filePath="src/screens/ProfileScreen.js"
            screenProps={{ ...props, currentUser }}
          >
            <ProfileScreen
              {...props}
              currentUser={currentUser}
              onLogout={onLogout}
            />
          </LivePageWrapper>
        )}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

function AppContent() {
  const [currentUser, setCurrentUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const RootWrapper = useLiveComponent("App.js", "default", React.Fragment);

  useEffect(() => {
    Notifications.requestPermissionsAsync().catch(() => {});
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        const snap = await getDoc(doc(db, "users", fbUser.uid));
        if (snap.exists()) setCurrentUser(snap.data());
      } else {
        setCurrentUser(null);
      }
      setBooting(false);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!currentUser?.firebaseUid) return;
    const ping = () => {
      updateDoc(doc(db, "users", currentUser.firebaseUid), {
        lastActive: Date.now(),
      }).catch(() => {});
    };
    ping();
    const timer = setInterval(ping, 60000);
    return () => clearInterval(timer);
  }, [currentUser?.firebaseUid]);

  if (booting) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "#000000",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <ActivityIndicator size="large" color="#0084FF" />
      </View>
    );
  }

  if (!currentUser) {
    return (
      <RootWrapper>
        <LivePageWrapper
          filePath="src/screens/LoginScreen.js"
          screenProps={{ onLoginSuccess: setCurrentUser }}
        >
          <LoginScreen onLoginSuccess={setCurrentUser} />
        </LivePageWrapper>
      </RootWrapper>
    );
  }

  return (
    <RootWrapper>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <NavigationContainer>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="MainTabs">
              {(props) => (
                <MainTabs
                  {...props}
                  currentUser={currentUser}
                  onLogout={() => setCurrentUser(null)}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="ChatRoom">
              {(props) => (
                <LivePageWrapper
                  filePath="src/screens/ChatRoomScreen.js"
                  screenProps={{ ...props, currentUser }}
                >
                  <ChatRoomScreen {...props} currentUser={currentUser} />
                </LivePageWrapper>
              )}
            </Stack.Screen>
          </Stack.Navigator>
        </NavigationContainer>
      </GestureHandlerRootView>
    </RootWrapper>
  );
}

export default function App() {
  return (
    <LiveIdeProvider>
      <AppContent />
    </LiveIdeProvider>
  );
}
