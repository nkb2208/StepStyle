import Login from './pages/Login';
import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom';
import Register from './pages/Register';
import HomePage from './pages/HomePage';
import ProductPage from './pages/ProductPage';
import Cart from './pages/Cart';
import Profile from './pages/Profile';
import Order from './pages/Order';
import CheckOut from './pages/Checkout';
import ProDuctDetail from './pages/Product-Detail';
import Admin from './pages/admin/Admin';
import AdminLogin from './pages/admin/AdminLogin';
import Rating from './pages/Rating';
import AfterSales from './pages/AfterSales';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path='/' element={<Navigate to="/home"/>}/>
        <Route path="/login" element={<Login/>} />
        <Route path='/home' element={<HomePage/>}/>
        <Route path="/register" element={<Register />} />
        <Route path="/products/*" element={<ProductPage/>}/>
        <Route path='/cart' element={<Cart/>}/>
        <Route path='/profile' element={<Profile/>}/>
        <Route path='/order' element={<Order/>}/>
        <Route path='/checkout/*' element={<CheckOut/>}/>
        <Route path='/detail' element={<ProDuctDetail/>}/>
        <Route path='/detail/:id' element={<ProDuctDetail/>}/>
        <Route path='/rating' element={<Rating/>}/>
        <Route path='/after-sales' element={<AfterSales/>}/>
        <Route path='/admin/login' element={<AdminLogin/>}/>
        <Route path='/admin/*' element={<Admin/>}/>
      </Routes>
    </BrowserRouter>
  );
}
