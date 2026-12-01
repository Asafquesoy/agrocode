import { DeviceHome } from "./recipe/DeviceHome";
import "./App.css";

// El marco (barra lateral + contenido) lo pinta DeviceHome, que es quien sabe
// qué sección está abierta.
function App() {
  return (
    <main className="app">
      <DeviceHome />
    </main>
  );
}

export default App;
