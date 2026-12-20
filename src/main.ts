import './style.css';
import { setupAnalytics } from './analytics';
import { createGame } from './game/config';

setupAnalytics();
createGame('game-field');
