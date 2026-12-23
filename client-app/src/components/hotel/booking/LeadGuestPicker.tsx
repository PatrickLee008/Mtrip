import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import TravelerPicker from '@/components/more/TravelerPicker';
import { colors } from '@/config/theme';
import type { LeadGuestForm } from '@/screens/hotel/bookingDemo';

export default function LeadGuestPicker({ onClose, setForm }: {
  onClose: () => void;
  setForm: React.Dispatch<React.SetStateAction<LeadGuestForm>>;
}) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  return (
    <Modal transparent visible={focused} animationType="fade" onRequestClose={onClose}>
      <View style={[styles.guestBackdrop, { paddingBottom: insets.bottom, paddingTop: insets.top }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.guestPanel}>
          <TravelerPicker
            confirmSelection
            onClose={onClose}
            onPick={(guest) => setForm(prev => ({
              ...prev, firstName: guest.first_name, lastName: guest.last_name, noLastName: !guest.last_name,
            }))}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  guestBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.4)' },
  guestPanel: { maxHeight: '90%', backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
});
