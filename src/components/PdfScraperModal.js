import React, { useState, useRef } from "react";
import {
  View, Text, Modal, TouchableOpacity, Image, FlatList, ActivityIndicator, StyleSheet
} from "react-native";
import { WebView } from "react-native-webview";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { Check, FileText, Upload, X } from "lucide-react-native";
import { uploadImageToHost } from "../config/firebase";

const PDF_SCRAPER_HTML = `
<!DOCTYPE html>
<html>
<head>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
</head>
<body style="background:#000;color:#fff;">
<canvas id="c"></canvas>
<script>
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  let chunks = [];

  function handleMsg(event) {
    try {
      const msg = JSON.parse(event.data);
      if (msg.type === 'START') {
        chunks = [];
      } else if (msg.type === 'CHUNK') {
        chunks.push(msg.data);
      } else if (msg.type === 'END') {
        scrapePdf(chunks.join(''));
        chunks = [];
      }
    } catch (e) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ERROR', error: e.message }));
    }
  }

  window.addEventListener('message', handleMsg);
  document.addEventListener('message', handleMsg);

  async function scrapePdf(base64Data) {
    try {
      const raw = atob(base64Data);
      const arr = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
      const pdf = await pdfjsLib.getDocument({ data: arr }).promise;
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'TOTAL', total: pdf.numPages }));
      const canvas = document.getElementById('c');
      const ctx = canvas.getContext('2d');
      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const viewport = page.getViewport({ scale: 1.1 });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: ctx, viewport }).promise;
        const jpeg = canvas.toDataURL('image/jpeg', 0.78);
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'PAGE', page: p, data: jpeg }));
      }
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'DONE' }));
    } catch (e) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ERROR', error: e.message }));
    }
  }

  window.onload = () => {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'READY' }));
  };
</script>
</body>
</html>
`;

export default function PdfScraperModal({ visible, onClose, onPagesConfirmed }) {
  const [pdfName, setPdfName] = useState("");
  const [pdfUri, setPdfUri] = useState(null);
  const [webReady, setWebReady] = useState(false);
  const [statusText, setStatusText] = useState("Select a PDF to scrape pages as JPEG");
  const [totalPages, setTotalPages] = useState(0);
  const [uploadedPages, setUploadedPages] = useState([]);
  const [stage, setStage] = useState("PICK");
  const webViewRef = useRef(null);

  const pickPdf = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        copyToCacheDirectory: true,
      });
      if (!res.canceled && res.assets?.[0]) {
        setPdfName(res.assets[0].name);
        setPdfUri(res.assets[0].uri);
        setStatusText(`Ready: ${res.assets[0].name}`);
      }
    } catch (e) {
      setStatusText("PDF pick error: " + e.message);
    }
  };

  const startScrape = async () => {
    if (!pdfUri || !webViewRef.current || !webReady) {
      setStatusText("Scraper engine loading... 2 second baad dobara tap karein.");
      return;
    }
    setUploadedPages([]);
    setStage("SCRAPING");
    setStatusText("Reading PDF safely in chunks...");

    try {
      const b64 = await FileSystem.readAsStringAsync(pdfUri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      webViewRef.current.postMessage(JSON.stringify({ type: "START" }));

      // Send in 100KB chunks to prevent Android Binder crash
      const CHUNK_SIZE = 100000;
      for (let i = 0; i < b64.length; i += CHUNK_SIZE) {
        const slice = b64.slice(i, i + CHUNK_SIZE);
        webViewRef.current.postMessage(JSON.stringify({ type: "CHUNK", data: slice }));
        await new Promise((r) => setTimeout(r, 15));
      }

      webViewRef.current.postMessage(JSON.stringify({ type: "END" }));
    } catch (e) {
      setStage("PICK");
      setStatusText("File read error: " + e.message);
    }
  };

  const handleWebMessage = async (event) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === "READY") {
        setWebReady(true);
      } else if (msg.type === "TOTAL") {
        setTotalPages(msg.total);
        setStatusText(`Found ${msg.total} pages. Converting & uploading...`);
      } else if (msg.type === "PAGE") {
        setStatusText(`Uploading page ${msg.page} of ${totalPages || "?"}...`);
        try {
          const url = await uploadImageToHost(msg.data, true);
          setUploadedPages((prev) => [...prev, { page: msg.page, url, selected: true }]);
        } catch (err) {
          setStatusText(`Page ${msg.page} upload failed, continuing...`);
        }
      } else if (msg.type === "DONE") {
        setStage("CATALOGUE");
      } else if (msg.type === "ERROR") {
        setStage("PICK");
        setStatusText("Scrape error: " + msg.error);
      }
    } catch (e) {}
  };

  const togglePageSelection = (pageNum) => {
    setUploadedPages((prev) =>
      prev.map((p) => (p.page === pageNum ? { ...p, selected: !p.selected } : p))
    );
  };

  const confirmSelected = () => {
    const selectedUrls = uploadedPages.filter((p) => p.selected).map((p) => p.url);
    if (selectedUrls.length === 0) return;
    onPagesConfirmed(selectedUrls);
    setStage("PICK");
    setPdfUri(null);
    setPdfName("");
    setUploadedPages([]);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>PDF Page Scraper</Text>
          <TouchableOpacity onPress={onClose}>
            <X color="#94A3B8" size={24} />
          </TouchableOpacity>
        </View>

        <View style={{ height: 1, width: 1, opacity: 0, position: "absolute" }}>
          <WebView
            ref={webViewRef}
            originWhitelist={["*"]}
            source={{ html: PDF_SCRAPER_HTML }}
            onMessage={handleWebMessage}
            javaScriptEnabled
            domStorageEnabled
          />
        </View>

        {stage === "PICK" && (
          <View style={styles.centerBox}>
            <FileText color="#0084FF" size={48} />
            <Text style={styles.status}>{statusText}</Text>

            <TouchableOpacity style={styles.secondaryBtn} onPress={pickPdf}>
              <Upload color="#0084FF" size={18} />
              <Text style={styles.secondaryBtnText}>
                {pdfName ? "Change PDF File" : "Choose PDF File"}
              </Text>
            </TouchableOpacity>

            {pdfUri && (
              <TouchableOpacity style={styles.primaryBtn} onPress={startScrape}>
                <Text style={styles.primaryBtnText}>Hit Scrape & Upload Pages</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {stage === "SCRAPING" && (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#0084FF" />
            <Text style={styles.status}>{statusText}</Text>
            <Text style={styles.subStatus}>
              Uploaded: {uploadedPages.length} / {totalPages || "..."}
            </Text>
          </View>
        )}

        {stage === "CATALOGUE" && (
          <View style={{ flex: 1 }}>
            <Text style={styles.catalogueHint}>
              All {uploadedPages.length} pages preselected — tap any page to unselect
            </Text>
            <FlatList
              data={uploadedPages}
              numColumns={2}
              keyExtractor={(item) => String(item.page)}
              contentContainerStyle={{ padding: 10 }}
              columnWrapperStyle={{ gap: 10 }}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[styles.pageCard, item.selected && styles.pageCardSelected]}
                  onPress={() => togglePageSelection(item.page)}
                >
                  <Image source={{ uri: item.url }} style={styles.pageThumb} />
                  <View style={styles.pageFooter}>
                    <Text style={styles.pageNum}>Page {item.page}</Text>
                    <View style={[styles.checkCircle, item.selected && styles.checkCircleActive]}>
                      {item.selected && <Check color="#FFFFFF" size={12} />}
                    </View>
                  </View>
                </TouchableOpacity>
              )}
            />
            <View style={styles.footerBar}>
              <TouchableOpacity style={styles.primaryBtn} onPress={confirmSelected}>
                <Text style={styles.primaryBtnText}>
                  Use Selected ({uploadedPages.filter((p) => p.selected).length} Pages)
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  header: {
    paddingTop: 48,
    paddingHorizontal: 16,
    paddingBottom: 14,
    backgroundColor: "#0B111A",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#1E293B",
  },
  title: { color: "#FFFFFF", fontSize: 18, fontWeight: "700" },
  centerBox: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, gap: 14 },
  status: { color: "#FFFFFF", fontSize: 15, textAlign: "center", fontWeight: "600" },
  subStatus: { color: "#0084FF", fontSize: 13, fontWeight: "700" },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#0B111A",
    borderWidth: 1,
    borderColor: "#1E293B",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 12,
    width: "100%",
    justifyContent: "center",
  },
  secondaryBtnText: { color: "#FFFFFF", fontWeight: "600", fontSize: 15 },
  primaryBtn: {
    backgroundColor: "#0084FF",
    paddingVertical: 14,
    borderRadius: 12,
    width: "100%",
    alignItems: "center",
  },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
  catalogueHint: { color: "#94A3B8", fontSize: 12, paddingHorizontal: 14, paddingTop: 10 },
  pageCard: {
    flex: 1,
    backgroundColor: "#0B111A",
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 10,
    borderWidth: 1.5,
    borderColor: "#1E293B",
  },
  pageCardSelected: { borderColor: "#0084FF" },
  pageThumb: { width: "100%", height: 190, resizeMode: "cover" },
  pageFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 8 },
  pageNum: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  checkCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#64748B",
    justifyContent: "center",
    alignItems: "center",
  },
  checkCircleActive: { backgroundColor: "#0084FF", borderColor: "#0084FF" },
  footerBar: { padding: 14, backgroundColor: "#0B111A", borderTopWidth: 1, borderTopColor: "#1E293B" },
});
