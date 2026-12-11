package com.gestion.sale;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Libère chaque minute le stock réservé par les commandes restées trop longtemps en attente
 * (durée réglable dans Paramètres). Chaque commande est traitée dans sa propre transaction.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ReservationExpiryJob {

    private final SaleRepository saleRepository;
    private final SaleService saleService;

    @Scheduled(fixedDelayString = "${app.reservation.check-interval-ms:60000}", initialDelay = 30000)
    public void releaseExpiredReservations() {
        List<Long> ids = saleRepository.findExpiredReservations(SaleStatus.EN_ATTENTE, LocalDateTime.now());
        for (Long id : ids) {
            try {
                if (saleService.expireReservation(id)) {
                    log.info("Réservation de stock expirée et libérée pour la commande {}", id);
                }
            } catch (RuntimeException e) {
                log.warn("Impossible de libérer la réservation de la commande {} : {}", id, e.getMessage());
            }
        }
    }
}
