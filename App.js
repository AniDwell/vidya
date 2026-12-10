import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Home, BookOpen, User, Ban } from "lucide-react-native";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, onSnapshot, updateDoc } from "firebase/firestore";
import * as Notifications from "expo-notifications";

import { auth, db } from "./src/config/firebase";
import { registerForPushNotificationsAsync } from "./src/utils/pushNotifications";
import LivePageWrapper, {
  LiveIdeProvider,
  useLiveComponent,
} from "./src/components/LiveCodeTerminal";
import LoginScreen from "./src/screens/LoginScreen";
import HomeScreen from "./src/screens/HomeScreen";
import ChatRoomScreen from "./src/screens/ChatRoomScreen";
import SyllabusScreen from "./src/screens/SyllabusScreen";
import ProfileScreen from "./src/screens/ProfileScreen";
import AdminScreen from "./src/screens/AdminScreen";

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
  const wasBannedRef = useRef(false);
  const RootWrapper = useLiveComponent("App.js", "default", React.Fragment);

  useEffect(() => {
    Notifications.requestPermissionsAsync().catch(() => {});
    let unsubUserDoc = null;

    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      if (unsubUserDoc) {
        unsubUserDoc();
        unsubUserDoc = null;
      }

      if (fbUser) {
        unsubUserDoc = onSnapshot(doc(db, "users", fbUser.uid), (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            if (data.banned && !wasBannedRef.current) {
              wasBannedRef.current = true;
              Notifications.scheduleNotificationAsync({
                content: {
                  title: "Account Blocked",
                  body: "You have been blocked by Redo Administration.",
                },
                trigger: null,
              });
            } else if (!data.banned) {
              wasBannedRef.current = false;
            }
            setCurrentUser(data);
          }
          setBooting(false);
        });
      } else {
        wasBannedRef.current = false;
        setCurrentUser(null);
        setBooting(false);
      }
    });

    return () => {
      unsubAuth();
      if (unsubUserDoc) unsubUserDoc();
    };
  }, []);

  // Register Expo Push Token & keep online status updated
  useEffect(() => {
    if (!currentUser?.firebaseUid || currentUser?.banned) return;
    registerForPushNotificationsAsync(currentUser.firebaseUid);

    const ping = () => {
      updateDoc(doc(db, "users", currentUser.firebaseUid), {
        lastActive: Date.now(),
      }).catch(() => {});
    };
    ping();
    const timer = setInterval(ping, 60000);
    return () => clearInterval(timer);
  }, [currentUser?.firebaseUid, currentUser?.banned]);

  if (booting) {
    return (
      <View style={styles.centerBlack}>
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

  if (currentUser.banned) {
    return (
      <View style={styles.centerBlack}>
        <Ban color="#EF4444" size={64} />
        <Text style={styles.blockedTitle}>You are blocked</Text>
        <Text style={styles.blockedSub}>
          Your Redo account ({currentUser.customUid}) has been suspended by an
          administrator.
        </Text>
        <TouchableOpacity
          style={styles.blockedSignOut}
          onPress={async () => {
            await signOut(auth);
            setCurrentUser(null);
          }}
        >
          <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Sign Out</Text>
        </TouchableOpacity>
      </View>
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
            <Stack.Screen name="AdminPanel">
              {(props) => <AdminScreen {...props} currentUser={currentUser} />}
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

const styles = StyleSheet.create({
  centerBlack: {
    flex: 1,
    backgroundColor: "#000000",
    justifyContent: "center",
    alignItems: "center",
    padding: 28,
  },
  blockedTitle: {
    color: "#FFFFFF",
    fontSize: 24,
    fontWeight: "800",
    marginTop: 18,
  },
  blockedSub: {
    color: "#94A3B8",
    fontSize: 14,
    textAlign: "center",
    marginTop: 8,
    marginBottom: 24,
  },
  blockedSignOut: {
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
});
