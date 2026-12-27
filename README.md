# Lukas Pro

App instalável (PWA) para registrar ganhos, despesas, quilometragem, combustível e metas diárias. Os dados são armazenados localmente no aparelho; use o backup JSON nas configurações para transferi-los ou guardá-los.

Na Análise Rápida, alterne entre gráficos de pizza para ganhos e gastos, um comparativo de ganhos x gastos em porcentagem e barras para quilometragem. Selecione uma data para ver os gráficos, os totais diários e cada lançamento de ganho, gasto ou KM daquele dia. Toque nas fatias ou na legenda para ver os valores.

No abastecimento, informe os litros e o preço por litro para calcular o total automaticamente. O último preço informado fica salvo no aparelho para os próximos lançamentos, mas pode ser alterado.

O painel de metas mostra os dias da semana em que a meta diária foi atingida e inclui um histórico mensal para consultar o lucro de cada dia e ver quando a meta foi batida. Também acompanha o lucro acumulado e a meta do mês.

Na aba Trabalho, registre os dias trabalhados ou de folga e informe os horários de início e término do turno e as entregas feitas por dia. A duração e os ganhos por hora e por entrega são calculados automaticamente a partir dos ganhos registrados naquela data.

O consumo da AZ160 é estimado pelos quilômetros lançados usando 31,5 km/L (média de 28–35 km/L). O custo estimado por KM usa o combustível consumido estimado e o preço médio por litro, somado aos outros gastos; o abastecimento comprado não é contado novamente.

## Publicação

O GitHub Actions publica o site no GitHub Pages automaticamente a cada alteração na branch `main`.

## Instalação

- **Android:** abra o site no Chrome e selecione **Instalar app** ou **Adicionar à tela inicial**.
- **iPhone:** abra no Safari, toque em **Compartilhar** e selecione **Adicionar à Tela de Início**.

O app e suas dependências visuais são servidos localmente e continuam funcionando offline após o primeiro carregamento.
