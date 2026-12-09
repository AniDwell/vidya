import React, { useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Home, Globe, BookOpen, User } from "lucide-react-native";

import LoginScreen from "./src/screens/LoginScreen";
import HomeScreen from "./src/screens/HomeScreen";
import ChatRoomScreen from "./src/screens/ChatRoomScreen";
import SyllabusScreen from "./src/screens/SyllabusScreen";
import ProfileScreen from "./src/screens/ProfileScreen";

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function MainTabs({ currentUser }) {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: "#0B111A", borderTopColor: "#1E293B", height: 62, paddingBottom: 8 },
        tabBarActiveTintColor: "#FF6B00",
        tabBarInactiveTintColor: "#64748B",
      }}
    >
      <Tab.Screen
        name="Home"
        options={{ tabBarIcon: ({ color }) => <Home color={color} size={22} /> }}
      >
        {(props) => <HomeScreen {...props} currentUser={currentUser} />}
      </Tab.Screen>

      <Tab.Screen
        name="Community"
        options={{ tabBarIcon: ({ color }) => <Globe color={color} size={22} /> }}
      >
        {(props) => <HomeScreen {...props} currentUser={currentUser} filterType="COMMUNITY" />}
      </Tab.Screen>

      <Tab.Screen
        name="Syllabus"
        options={{ tabBarIcon: ({ color }) => <BookOpen color={color} size={22} /> }}
      >
        {(props) => <SyllabusScreen {...props} currentUser={currentUser} />}
      </Tab.Screen>

      <Tab.Screen
        name="Profile"
        options={{ tabBarIcon: ({ color }) => <User color={color} size={22} /> }}
      >
        {(props) => <ProfileScreen {...props} currentUser={currentUser} />}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

export default function App() {
  const [currentUser, setCurrentUser] = useState(null);

  if (!currentUser) {
    return <LoginScreen onLoginSuccess={setCurrentUser} />;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="MainTabs">
            {(props) => <MainTabs {...props} currentUser={currentUser} />}
          </Stack.Screen>
          <Stack.Screen name="ChatRoom">
            {(props) => <ChatRoomScreen {...props} currentUser={currentUser} />}
          </Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
    </GestureHandlerRootView>
  );
}
