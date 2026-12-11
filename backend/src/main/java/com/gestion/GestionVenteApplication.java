package com.gestion;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class GestionVenteApplication {

    public static void main(String[] args) {
        SpringApplication.run(GestionVenteApplication.class, args);
    }
}
