  const handleSecretTap = (e) => {
    const touchY = e?.nativeEvent?.pageY ?? 0;
    if (touchY > 130) return; // Sirf top header area mein 5 taps count honge

    const now = Date.now();
    if (now - lastTapTime.current < 1000) {
      tapCount.current += 1;
    } else {
      tapCount.current = 1;
    }
    lastTapTime.current = now;

    if (tapCount.current >= 5) {
      tapCount.current = 0;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setPassInput("");
      setPassError("");
      setPassModal(true);
    }
  };
