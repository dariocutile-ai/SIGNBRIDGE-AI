import sys
import cv2
import time
import csv
import os
import pickle
import numpy as np
import mediapipe as mp
from collections import deque, Counter
from PyQt5.QtWidgets import (QApplication, QMainWindow, QWidget, QVBoxLayout,
                             QHBoxLayout, QLabel, QPushButton, QTextEdit,
                             QLineEdit, QMessageBox, QInputDialog, QFrame,
                             QGroupBox, QGraphicsDropShadowEffect)
from PyQt5.QtCore import QThread, pyqtSignal, Qt
from PyQt5.QtGui import QImage, QPixmap, QFont, QColor

# ==========================================
# ARCHIVO: hand_detector.py (Lógica MediaPipe)
# ==========================================
class HandDetector:
    def __init__(self, max_hands=1, detection_con=0.7, track_con=0.5):
        self.mp_hands = mp.solutions.hands
        self.hands = self.mp_hands.Hands(
            static_image_mode=False,
            max_num_hands=max_hands,
            min_detection_confidence=detection_con,
            min_tracking_confidence=track_con
        )
        self.mp_draw = mp.solutions.drawing_utils

    def process_frame(self, frame):
        img_rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        results = self.hands.process(img_rgb)
        landmarks_list = []

        if results.multi_hand_landmarks:
            for hand_lms in results.multi_hand_landmarks:
                self.mp_draw.draw_landmarks(frame, hand_lms, self.mp_hands.HAND_CONNECTIONS)
                
                # Extraer y normalizar landmarks (relativo a la muñeca)
                base_x, base_y = hand_lms.landmark[0].x, hand_lms.landmark[0].y
                for lm in hand_lms.landmark:
                    landmarks_list.extend([lm.x - base_x, lm.y - base_y, lm.z])
        
        return frame, landmarks_list

# ==========================================
# ARCHIVOS: capturar_datos.py / train_model.py
# ==========================================
class SignModelManager:
    def __init__(self, csv_file='datos_senas.csv', model_file='modelo.pkl', scaler_file='scaler.pkl'):
        self.csv_file = csv_file
        self.model_file = model_file
        self.scaler_file = scaler_file
        self.model = None
        self.scaler = None
        self.load_model()

    def save_landmark_data(self, label, landmarks):
        file_exists = os.path.isfile(self.csv_file)
        with open(self.csv_file, mode='a', newline='') as f:
            writer = csv.writer(f)
            if not file_exists:
                header = ['label'] + [f'lm_{i}' for i in range(len(landmarks))]
                writer.writerow(header)
            writer.writerow([label] + landmarks)

    def train_model(self):
        if not os.path.isfile(self.csv_file):
            return False, "No hay datos para entrenar. Captura datos primero."
        
        try:
            from sklearn.ensemble import RandomForestClassifier
            from sklearn.preprocessing import StandardScaler
            import pandas as pd

            data = pd.read_csv(self.csv_file)
            X = data.iloc[:, 1:].values
            y = data.iloc[:, 0].values

            if len(np.unique(y)) < 2:
                return False, "Se necesitan al menos 2 señas diferentes para entrenar el modelo."

            self.scaler = StandardScaler()
            X_scaled = self.scaler.fit_transform(X)

            self.model = RandomForestClassifier(n_estimators=100, random_state=42)
            self.model.fit(X_scaled, y)

            with open(self.model_file, 'wb') as f:
                pickle.dump(self.model, f)
            with open(self.scaler_file, 'wb') as f:
                pickle.dump(self.scaler, f)
                
            return True, "Modelo entrenado y guardado con éxito."
        except Exception as e:
            return False, f"Error en entrenamiento: {str(e)}"

    def load_model(self):
        if os.path.isfile(self.model_file) and os.path.isfile(self.scaler_file):
            with open(self.model_file, 'rb') as f:
                self.model = pickle.load(f)
            with open(self.scaler_file, 'rb') as f:
                self.scaler = pickle.load(f)
            return True
        return False

    def predict(self, landmarks):
        if self.model is None or self.scaler is None:
            return None
        try:
            X_pred = self.scaler.transform([landmarks])
            prediction = self.model.predict(X_pred)[0]
            prob = np.max(self.model.predict_proba(X_pred))
            return prediction if prob > 0.6 else None
        except:
            return None

# ==========================================
# ARCHIVO: predict_live.py (Hilo de Video)
# ==========================================
class VideoThread(QThread):
    change_pixmap_signal = pyqtSignal(np.ndarray)
    fps_signal = pyqtSignal(int)
    prediction_signal = pyqtSignal(str)
    status_signal = pyqtSignal(str)

    def __init__(self):
        super().__init__()
        self._run_flag = True
        self.detector = HandDetector()
        self.model_manager = SignModelManager()
        
        self.mode = "IDLE" # Modos: IDLE, CAPTURE, PREDICT
        self.capture_label = ""
        self.capture_count = 0
        self._trigger_snapshot = False # Bandera para captura manual
        
        self.prediction_buffer = deque(maxlen=15)

    def run(self):
        cap = cv2.VideoCapture(0)
        prev_time = 0

        while self._run_flag:
            ret, cv_img = cap.read()
            if not ret:
                continue
            
            cv_img = cv2.flip(cv_img, 1) # Efecto espejo
            cv_img, landmarks = self.detector.process_frame(cv_img)

            # Lógica de Captura MANUAL
            if self.mode == "CAPTURE":
                # Mostrar indicador en pantalla
                cv2.putText(cv_img, f"MODO CAPTURA: {self.capture_label}", (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 165, 255), 2)
                cv2.putText(cv_img, f"Muestras: {self.capture_count}", (10, 60), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 165, 255), 2)
                
                # Si el usuario presionó el botón de capturar frame
                if self._trigger_snapshot:
                    if landmarks:
                        self.model_manager.save_landmark_data(self.capture_label, landmarks)
                        self.capture_count += 1
                        self.status_signal.emit(f"Frame guardado ({self.capture_count} muestras)")
                        
                        # Efecto visual de "Flash" para confirmar la captura
                        cv2.rectangle(cv_img, (0,0), (cv_img.shape[1], cv_img.shape[0]), (255, 255, 255), 15)
                    else:
                        self.status_signal.emit("Error: No se detectó ninguna mano para capturar.")
                    
                    # Apagar la bandera esperando el siguiente clic
                    self._trigger_snapshot = False

            # Lógica de Predicción
            elif self.mode == "PREDICT" and landmarks:
                pred = self.model_manager.predict(landmarks)
                if pred:
                    self.prediction_buffer.append(pred)
                    most_common_pred = Counter(self.prediction_buffer).most_common(1)[0][0]
                    self.prediction_signal.emit(most_common_pred)
                    
                    # Mostrar predicción en el video
                    cv2.putText(cv_img, most_common_pred, (10, 50), cv2.FONT_HERSHEY_SIMPLEX, 1.5, (0, 255, 0), 3)

            # Cálculo de FPS
            current_time = time.time()
            fps = int(1 / (current_time - prev_time)) if (current_time - prev_time) > 0 else 0
            prev_time = current_time
            self.fps_signal.emit(fps)

            self.change_pixmap_signal.emit(cv_img)

        cap.release()

    def stop(self):
        self._run_flag = False
        self.wait()

    def start_capture_session(self, label):
        self.capture_label = label
        self.capture_count = 0
        self.mode = "CAPTURE"
        self._trigger_snapshot = False
        self.status_signal.emit(f"Sesión iniciada. Listo para capturar '{label}'.")

    def take_manual_snapshot(self):
        self._trigger_snapshot = True

    def end_capture_session(self):
        self.mode = "IDLE"
        self.status_signal.emit(f"Sesión finalizada. Total muestras de '{self.capture_label}': {self.capture_count}")

    def toggle_prediction(self, state):
        if state:
            if self.model_manager.load_model():
                self.mode = "PREDICT"
                self.prediction_buffer.clear()
                self.status_signal.emit("Modo predicción IA activado.")
                return True
            else:
                self.status_signal.emit("Error: Entrena el modelo primero.")
                return False
        else:
            self.mode = "IDLE"
            self.status_signal.emit("Cámara lista. Esperando acción.")
            return True


# ==========================================
# ARCHIVO: ui_app.py / main.py (Frontend PyQt5)
# ==========================================
class SignBridgeApp(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("SignBridge AI - Lenguaje de Señas")
        self.resize(1150, 750)
        self.current_prediction = ""
        
        # Crear directorio para las imágenes de las señas si no existe
        self.assets_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", "senas")
        if not os.path.exists(self.assets_dir):
            os.makedirs(self.assets_dir, exist_ok=True)
            
        self.setup_ui()
        
        # Hilo de Video
        self.thread = VideoThread()
        self.thread.change_pixmap_signal.connect(self.update_image)
        self.thread.fps_signal.connect(self.update_fps)
        self.thread.prediction_signal.connect(self.handle_prediction)
        self.thread.status_signal.connect(self.update_status)
        self.thread.start()

    def add_shadow(self, widget):
        shadow = QGraphicsDropShadowEffect()
        shadow.setBlurRadius(20)
        shadow.setColor(QColor(0, 0, 0, 80))
        shadow.setOffset(0, 4)
        widget.setGraphicsEffect(shadow)

    def setup_ui(self):
        # Estilos Profesionales y Dinámicos
        self.setStyleSheet("""
            QMainWindow { background-color: #0f172a; } /* Slate 900 oscuro elegante */
            QLabel { color: #f8fafc; font-family: 'Segoe UI', sans-serif; }
            
            /* Paneles Principales */
            QFrame#panel { 
                background-color: #1e293b; /* Slate 800 */
                border-radius: 16px; 
            }
            
            /* Botón Estándar (Azul Dinámico) */
            QPushButton {
                background-color: qlineargradient(x1:0, y1:0, x2:1, y2:0, stop:0 #3b82f6, stop:1 #2563eb);
                color: white; border-radius: 10px; padding: 12px; font-weight: bold; font-size: 14px;
            }
            QPushButton:hover {
                background-color: qlineargradient(x1:0, y1:0, x2:1, y2:0, stop:0 #60a5fa, stop:1 #3b82f6);
            }
            QPushButton:pressed { background-color: #1d4ed8; }
            QPushButton:disabled { background-color: #334155; color: #64748b; }
            
            /* Botón de Captura (Verde Esmeralda) */
            QPushButton#btnSnapshot {
                background-color: qlineargradient(x1:0, y1:0, x2:1, y2:0, stop:0 #10b981, stop:1 #059669);
            }
            QPushButton#btnSnapshot:hover {
                background-color: qlineargradient(x1:0, y1:0, x2:1, y2:0, stop:0 #34d399, stop:1 #10b981);
            }
            
            /* Botones de Detener/Eliminar (Rojo Coral) */
            QPushButton#btnStop {
                background-color: qlineargradient(x1:0, y1:0, x2:1, y2:0, stop:0 #ef4444, stop:1 #dc2626);
            }
            QPushButton#btnStop:hover {
                background-color: qlineargradient(x1:0, y1:0, x2:1, y2:0, stop:0 #f87171, stop:1 #ef4444);
            }
            
            /* Campos de Texto y Chat */
            QTextEdit, QLineEdit {
                background-color: #0f172a; color: #f8fafc;
                border: 2px solid #334155; border-radius: 10px; padding: 12px; font-size: 14px;
            }
            QLineEdit:focus { border: 2px solid #3b82f6; }
            
            /* Cajas Agrupadoras (GroupBox) */
            QGroupBox {
                font-weight: bold; color: #94a3b8; font-size: 13px;
                border: 2px solid #334155; border-radius: 12px; margin-top: 15px; padding-top: 15px;
            }
            QGroupBox::title { subcontrol-origin: margin; left: 15px; padding: 0 5px; }
        """)

        central_widget = QWidget()
        self.setCentralWidget(central_widget)
        main_layout = QHBoxLayout(central_widget)
        main_layout.setContentsMargins(20, 20, 20, 20)
        main_layout.setSpacing(20)

        # --- PANEL IZQUIERDO: CÁMARA Y CONTROLES ---
        left_panel = QFrame()
        left_panel.setObjectName("panel")
        self.add_shadow(left_panel)
        left_layout = QVBoxLayout(left_panel)
        left_layout.setContentsMargins(20, 20, 20, 20)
        left_layout.setSpacing(15)

        # Encabezado Panel Izquierdo
        title_cam = QLabel("🎥 Visor en Tiempo Real")
        title_cam.setFont(QFont("Segoe UI", 16, QFont.Bold))
        left_layout.addWidget(title_cam)

        # Visor de video
        self.video_label = QLabel("Cargando Cámara...")
        self.video_label.setAlignment(Qt.AlignCenter)
        self.video_label.setStyleSheet("background-color: #000; border-radius: 12px; border: 3px solid #334155;")
        self.video_label.setMinimumSize(640, 480)
        left_layout.addWidget(self.video_label)

        # --- SECCIÓN: CONTROLES DE CAPTURA ---
        group_capture = QGroupBox("📸 Módulo de Captura (Enseñar Señas)")
        capture_controls_layout = QHBoxLayout(group_capture)
        
        self.btn_new_sign = QPushButton("✨ Nueva Seña")
        self.btn_new_sign.clicked.connect(self.start_capture_session)
        
        self.btn_snapshot = QPushButton("📸 Capturar Frame")
        self.btn_snapshot.setObjectName("btnSnapshot")
        self.btn_snapshot.setEnabled(False)
        self.btn_snapshot.clicked.connect(self.take_snapshot)
        
        self.btn_end_capture = QPushButton("⏹️ Terminar")
        self.btn_end_capture.setObjectName("btnStop")
        self.btn_end_capture.setEnabled(False)
        self.btn_end_capture.clicked.connect(self.end_capture_session)

        capture_controls_layout.addWidget(self.btn_new_sign)
        capture_controls_layout.addWidget(self.btn_snapshot)
        capture_controls_layout.addWidget(self.btn_end_capture)
        left_layout.addWidget(group_capture)

        # --- SECCIÓN: CONTROLES DE INTELIGENCIA ARTIFICIAL ---
        group_ai = QGroupBox("🧠 Motor de Inteligencia Artificial")
        model_controls_layout = QHBoxLayout(group_ai)
        
        self.btn_train = QPushButton("⚙️ Entrenar Modelo")
        self.btn_train.clicked.connect(self.train_model)
        
        self.btn_predict = QPushButton("🤖 Iniciar Traducción IA")
        self.btn_predict.setCheckable(True)
        self.btn_predict.clicked.connect(self.toggle_prediction)

        model_controls_layout.addWidget(self.btn_train)
        model_controls_layout.addWidget(self.btn_predict)
        left_layout.addWidget(group_ai)

        # --- SECCIÓN: PREDICCIÓN DESTACADA ---
        self.lbl_large_text = QLabel("Esperando...")
        self.lbl_large_text.setAlignment(Qt.AlignCenter)
        self.lbl_large_text.setFont(QFont("Segoe UI", 26, QFont.Bold))
        self.lbl_large_text.setStyleSheet("color: #34d399; background-color: #0f172a; border-radius: 12px; padding: 10px;")
        left_layout.addWidget(self.lbl_large_text)

        # Status Bar simulada
        status_layout = QHBoxLayout()
        self.lbl_status = QLabel("Estado: Iniciando sistema...")
        self.lbl_status.setStyleSheet("color: #94a3b8; font-size: 13px; font-weight: bold;")
        self.lbl_fps = QLabel("FPS: 0")
        self.lbl_fps.setStyleSheet("color: #3b82f6; font-size: 13px; font-weight: bold;")
        self.lbl_fps.setAlignment(Qt.AlignRight)
        
        status_layout.addWidget(self.lbl_status)
        status_layout.addWidget(self.lbl_fps)
        left_layout.addLayout(status_layout)

        main_layout.addWidget(left_panel, stretch=6)

        # --- PANEL DERECHO: CHAT INTERACTIVO ---
        right_panel = QFrame()
        right_panel.setObjectName("panel")
        self.add_shadow(right_panel)
        right_layout = QVBoxLayout(right_panel)
        right_layout.setContentsMargins(20, 20, 20, 20)
        right_layout.setSpacing(15)

        header_chat = QLabel("💬 Chat Inclusivo")
        header_chat.setFont(QFont("Segoe UI", 16, QFont.Bold))
        header_chat.setAlignment(Qt.AlignCenter)
        right_layout.addWidget(header_chat)

        self.chat_history = QTextEdit()
        self.chat_history.setReadOnly(True)
        # Limpiamos el borde interno para que parezca una app móvil
        self.chat_history.setStyleSheet("border: none; background-color: #0f172a; border-radius: 12px; padding: 10px;")
        self.chat_history.setHtml("<div style='color: #94a3b8; text-align: center; margin-top: 50px;'>Historial de la conversación...<br>La IA traducirá las señas aquí.</div>")
        right_layout.addWidget(self.chat_history)

        # Input y botones de chat
        chat_input_layout = QHBoxLayout()
        self.txt_input = QLineEdit()
        self.txt_input.setPlaceholderText("Escribe un mensaje aquí...")
        self.txt_input.returnPressed.connect(self.send_text_message)
        
        self.btn_send = QPushButton("Enviar")
        self.btn_send.clicked.connect(self.send_text_message)
        
        self.btn_clear = QPushButton("🗑️")
        self.btn_clear.setObjectName("btnStop")
        self.btn_clear.setFixedWidth(50)
        self.btn_clear.clicked.connect(self.clear_chat)

        chat_input_layout.addWidget(self.txt_input)
        chat_input_layout.addWidget(self.btn_send)
        chat_input_layout.addWidget(self.btn_clear)
        right_layout.addLayout(chat_input_layout)

        main_layout.addWidget(right_panel, stretch=4)

    # --- FUNCIONES DE LÓGICA DE INTERFAZ ---
    def update_image(self, cv_img):
        qt_img = self.convert_cv_qt(cv_img)
        self.video_label.setPixmap(qt_img)

    def convert_cv_qt(self, cv_img):
        rgb_image = cv2.cvtColor(cv_img, cv2.COLOR_BGR2RGB)
        h, w, ch = rgb_image.shape
        bytes_per_line = ch * w
        convert_to_Qt_format = QImage(rgb_image.data, w, h, bytes_per_line, QImage.Format_RGB888)
        p = convert_to_Qt_format.scaled(self.video_label.width(), self.video_label.height(), Qt.KeepAspectRatio)
        return QPixmap.fromImage(p)

    def update_fps(self, fps):
        self.lbl_fps.setText(f"FPS: {fps}")

    def update_status(self, text):
        self.lbl_status.setText(f"Estado: {text}")

    # --- FUNCIONES DE CAPTURA MANUAL ---
    def start_capture_session(self):
        if self.btn_predict.isChecked():
            self.btn_predict.click()

        text, ok = QInputDialog.getText(self, 'Nueva Seña', 'Ingresa el nombre/letra de la seña:')
        if ok and text:
            self.btn_new_sign.setEnabled(False)
            self.btn_snapshot.setEnabled(True)
            self.btn_end_capture.setEnabled(True)
            self.thread.start_capture_session(text.upper())

    def take_snapshot(self):
        self.thread.take_manual_snapshot()

    def end_capture_session(self):
        self.btn_new_sign.setEnabled(True)
        self.btn_snapshot.setEnabled(False)
        self.btn_end_capture.setEnabled(False)
        self.thread.end_capture_session()

    def train_model(self):
        self.update_status("Entrenando modelo IA, por favor espera...")
        QApplication.processEvents() 
        
        success, msg = self.thread.model_manager.train_model()
        if success:
            QMessageBox.information(self, "Éxito", msg)
        else:
            QMessageBox.warning(self, "Error", msg)
        self.update_status("Listo.")

    def toggle_prediction(self, checked):
        if not self.btn_new_sign.isEnabled():
            QMessageBox.warning(self, "Atención", "Termina la sesión de captura primero.")
            self.btn_predict.setChecked(False)
            return

        success = self.thread.toggle_prediction(checked)
        if checked and success:
            self.btn_predict.setText("🛑 Detener IA")
            self.btn_predict.setObjectName("btnStop")
            self.btn_predict.style().unpolish(self.btn_predict)
            self.btn_predict.style().polish(self.btn_predict)
            self.current_prediction = ""
            self.lbl_large_text.setText("Traduciendo...")
        else:
            self.btn_predict.setChecked(False)
            self.btn_predict.setText("🤖 Iniciar Traducción IA")
            self.btn_predict.setObjectName("")
            self.btn_predict.style().unpolish(self.btn_predict)
            self.btn_predict.style().polish(self.btn_predict)
            self.lbl_large_text.setText("Esperando...")

    def handle_prediction(self, pred):
        self.lbl_large_text.setText(f"👁️ {pred}")
        
        if pred != self.current_prediction:
            self.current_prediction = pred
            self.append_to_chat("seña", pred)

    # ==========================================
    # NUEVO: LÓGICA DE TEXTO A IMÁGENES (INTELIGENTE)
    # ==========================================
    def text_to_signs_html(self, text):
        """Convierte una cadena de texto en HTML, buscando primero frases completas, luego palabras, y finalmente letras."""
        html_output = "<div style='display: block; margin-top: 5px;'>"
        clean_text = text.strip().upper()
        
        # 1. Intentar encontrar una imagen para TODA LA FRASE (Ej: "I LOVE YOU" -> "I_LOVE_YOU.png")
        phrase_img_name = clean_text.replace(" ", "_")
        phrase_path = os.path.join(self.assets_dir, f"{phrase_img_name}.png").replace('\\', '/')
        
        if os.path.exists(phrase_path):
            # Si encuentra la frase completa, muestra solo esa imagen en grande
            html_output += f"<img src='file:///{phrase_path}' height='70' style='margin: 2px; border-radius: 5px;' title='{clean_text}'>"
        else:
            # 2. Si no hay imagen para la frase, procesar PALABRA por PALABRA
            words = clean_text.split()
            for i, word in enumerate(words):
                word_path = os.path.join(self.assets_dir, f"{word}.png").replace('\\', '/')
                
                if os.path.exists(word_path):
                    # Si la palabra completa tiene imagen (Ej: "HOLA.png")
                    html_output += f"<img src='file:///{word_path}' height='60' style='margin: 2px; border-radius: 5px;' title='{word}'>"
                else:
                    # 3. Si no hay imagen de palabra, DELETREAR letra por letra
                    for char in word:
                        if char.isalpha() or char.isdigit():
                            char_path = os.path.join(self.assets_dir, f"{char}.png").replace('\\', '/')
                            if os.path.exists(char_path):
                                html_output += f"<img src='file:///{char_path}' width='50' height='50' style='margin: 2px; border-radius: 5px;' title='{char}'>"
                            else:
                                html_output += f"<span style='display: inline-block; width: 46px; height: 46px; line-height: 46px; text-align: center; background-color: #334155; color: #94a3b8; border-radius: 8px; margin: 2px; font-weight: bold; border: 2px solid #475569;'>{char}</span>"
                
                # Añadir un espacio visual entre palabras
                if i < len(words) - 1:
                    html_output += "<span style='display: inline-block; width: 20px;'></span>"
                
        html_output += "</div>"
        return html_output

    def send_text_message(self):
        text = self.txt_input.text().strip()
        if text:
            # 1. Mostrar texto del usuario
            self.append_to_chat("usuario", text)
            self.txt_input.clear()
            
            # 2. Convertir ese texto a un bloque HTML con las imágenes de las señas
            sign_images_html = self.text_to_signs_html(text)
            
            # 3. Mostrar respuesta del bot
            self.append_to_chat("bot", f"Traducción a señas:<br>{sign_images_html}")

    def append_to_chat(self, tipo_mensaje, mensaje):
        # Crear burbujas de chat dinámicas usando HTML dentro de QTextEdit
        if tipo_mensaje == "seña":
            # Burbuja Verde (IA detectó seña) - Alineada a la izquierda
            html = f"""
            <div style='margin-bottom: 10px;'>
                <span style='color: #10b981; font-weight: bold; font-size: 12px;'>🤖 Sistema detectó (Cámara):</span><br>
                <div style='background-color: #064e3b; color: #a7f3d0; padding: 10px; border-radius: 8px; display: inline-block; font-size: 14px;'>
                    <b>{mensaje}</b>
                </div>
            </div>
            """
        elif tipo_mensaje == "usuario":
            # Burbuja Azul (Texto escrito por usuario) - "Alineada a la derecha" visualmente
            html = f"""
            <div style='margin-bottom: 10px; text-align: right;'>
                <span style='color: #3b82f6; font-weight: bold; font-size: 12px;'>🧑 Tú escribiste:</span><br>
                <div style='background-color: #1e3a8a; color: #bfdbfe; padding: 10px; border-radius: 8px; display: inline-block; font-size: 14px;'>
                    {mensaje}
                </div>
            </div>
            """
        else:
            # Burbuja del Bot respondiendo con la generación de imágenes (Texto -> Señas)
            html = f"""
            <div style='margin-bottom: 10px;'>
                <span style='color: #8b5cf6; font-weight: bold; font-size: 12px;'>🤖 SignBridge Bot (Respuesta):</span><br>
                <div style='background-color: #2e1065; color: #ddd6fe; padding: 10px; border-radius: 8px; display: inline-block; font-size: 13px;'>
                    {mensaje}
                </div>
            </div>
            """
        
        # Eliminar el placeholder inicial si es el primer mensaje
        if "Historial de la conversación" in self.chat_history.toPlainText():
            self.chat_history.clear()
            
        self.chat_history.append(html)

    def clear_chat(self):
        self.chat_history.clear()
        self.chat_history.setHtml("<div style='color: #94a3b8; text-align: center; margin-top: 50px;'>Historial de la conversación...<br>La IA traducirá las señas aquí.</div>")

    def closeEvent(self, event):
        self.thread.stop()
        event.accept()

if __name__ == "__main__":
    app = QApplication(sys.argv)
    window = SignBridgeApp()
    window.show()
    sys.exit(app.exec_())